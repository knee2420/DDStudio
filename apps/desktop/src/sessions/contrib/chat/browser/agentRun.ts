import type { AgentUiEvent } from 'agent-ui';
import type { Addition, CallId, ConversationId, OpenPage, ReviewSummary, TaskId, TaskRequest } from 'contracts';
import { onUnexpectedError } from '../../../../base/common/event';
import { createId } from '../../../../base/common/ids';
import { DisposableStore } from '../../../../base/common/lifecycle';
import { AddMessage, AgentProgressed, CancelAgent, InvokeAgent, type HistoryMessage } from '../../../../platform/agentHost/common/agentHost';
import { ApprovalPolicySetting, ExecutionPolicySetting } from '../../../../platform/agentTasks/common/agentPermissions';
import { BeginTask, EndTask, TaskEnded } from '../../../../platform/agentTasks/common/agentTasks';
import { AppError } from '../../../../platform/ipc/common/appError';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import type { INotificationService } from '../../../../platform/notification/common/notification';
import type { ISettingsService } from '../../../../platform/settings/common/settings';
import { DiscardSnapshots, SaveSnapshots } from '../../../../platform/snapshots/common/snapshots';
import { toLiveSnapshot } from '../../../../workbench/contrib/documentTools/common/agent/liveSnapshot';
import type { IEditorService } from '../../../../workbench/services/editor/common/editorService';
import type { ITextFileService } from '../../../../workbench/services/textfile/common/textfiles';
import type { IContextSourcesService } from '../../../browser/contextSources';
import { isSameScope, toRequestContext, type SentContext } from '../../../services/contextSources/common/contextSources';
import { mergeReviews, type IJobOutcomes } from '../../../services/jobOutcomes/common/jobOutcomes';
import { GetRun, type ITaskViewService } from '../../../services/tasks/common/tasks';
import { DEFAULT_LIMITS, type SentExtra } from '../common/chatService';
import { isEnded, isTopLevel, toToolRecord } from '../common/conversationCodec';
import { EventQueue } from './eventQueue';

export interface AgentRunServices {
  workbench: IContractChannel;
  agent: IContractChannel;
  tasks: ITaskViewService;
  texts: ITextFileService;
  editors: IEditorService;
  outcomes: IJobOutcomes;
  settings: ISettingsService;
  sources: IContextSourcesService;
  notifications: INotificationService;
}
export interface AgentRunInput {
  conversationId: ConversationId;
  prompt: string;
  extra: SentExtra & { sent: SentContext };
  history: HistoryMessage[];
  /** 이 대화에서 앞서 시킨 일들 */
  jobIds: readonly TaskId[];
  /** 같은 자리에서 앞서 시킨 일들. 최근 것부터. 처음 보내는 것이면 비어 있다 */
  earlierIds: readonly TaskId[];
}

/** 시킨 일 하나를 맡기고, 끝날 때까지 지켜본다 */
export class AgentRun {
  readonly taskId: TaskId;
  readonly events = new EventQueue();
  private readonly listening = new DisposableStore();
  private readonly calls = new Set<CallId>();
  private ended = false;
  /** 본체에 적었는지, 에이전트에게 맡겼는지 */
  private begun = false;
  private invoked = false;

  constructor(
    private readonly services: AgentRunServices,
    private readonly input: AgentRunInput,
  ) {
    this.taskId = input.extra.resume ?? createId('task');
    void this.start().catch((error: unknown) => void this.fail(error));
  }

  private async start(): Promise<void> {
    const { workbench, agent, texts } = this.services;
    const { extra, history } = this.input;
    const request = extra.resume === null ? await this.createRequest() : await this.resumeRequest();
    if (this.ended) return;
    const { allowed } = await workbench.call(BeginTask, { request });
    this.begun = true;
    if (this.ended) return this.endHost('stopped');
    this.listen();
    // 에이전트는 파일을 읽으므로 쓰던 글을 먼저 저장한다.
    if (extra.resume === null && request.permission !== 'read_only') await texts.saveAll().catch(onUnexpectedError);
    if (this.isEnded()) return;
    this.invoked = true;
    await agent.call(InvokeAgent, { request: { ...request, allowed }, history });
  }
  private isEnded(): boolean {
    return this.ended;
  }

  private async createRequest(): Promise<TaskRequest> {
    const { workbench, editors, texts, settings } = this.services;
    const { conversationId, prompt, extra } = this.input;
    // 저장하지 않은 글이 있을 수 있어, 알려 주지 않는 탭이라도 사본은 모두 맡긴다
    const uris = [...new Set(editors.tabs.get().flatMap((tab) => tab.uri ?? []))];
    const documents = uris.flatMap((uri) => texts.get(uri) ?? []).map((model) => toLiveSnapshot(model, editors));
    const { snapshots } = await workbench.call(SaveSnapshots, { taskId: this.taskId, documents });
    const previousReview = await this.readReviews();
    const sent = this.renewSent();
    const seen = toRequestContext(sent, extra.context);
    const configuredExec = settings.observe(ExecutionPolicySetting).get();
    const configuredApproval = settings.observe(ApprovalPolicySetting).get();
    const execution = extra.permission === 'read_only' || extra.permission === 'allow_edits' ? 'auto' : (extra.execution ?? configuredExec);
    const approval = extra.permission === 'allow_edits' ? 'immediate' : extra.permission === 'read_only' ? 'review' : (extra.approval ?? configuredApproval);
    return {
      taskId: this.taskId,
      conversationId,
      prompt,
      ...seen,
      snapshotIds: snapshots.map(({ snapshotId }) => snapshotId),
      claimId: extra.claimId,
      allowed: [],
      scope: { ...seen.scope, ...(extra.web !== null && { web: extra.web }) },
      permission: extra.permission,
      execution,
      approval,
      limits: extra.limits ?? DEFAULT_LIMITS,
      previousReview,
      resume: false,
    };
  }
  private async resumeRequest(): Promise<TaskRequest> {
    const { run } = await this.services.workbench.call(GetRun, { taskId: this.taskId });
    const { extra } = this.input;
    const { pages, closed } = this.services.sources.relinkPages(run.request.openPages);
    this.tellClosed(closed);
    return { ...run.request, openPages: pages, resume: true, limits: extra.limits ?? run.request.limits };
  }
  /** 고른 범위는 처음 보낼 때의 것을 지키고, 웹 탭의 번호만 지금 것으로 바꾼다. 처음과 달라진 것은 사람에게 알린다 */
  private renewSent(): SentContext {
    const { sources, notifications } = this.services;
    const { extra, earlierIds } = this.input;
    const { pages, closed } = sources.relinkPages(extra.sent.openPages);
    const sent = { ...extra.sent, openPages: pages };
    // 웹을 껐거나 조각만 보게 했으면 처음부터 알리지 않는 탭이다
    if (toRequestContext(extra.sent, extra.context).openPages.length > 0) this.tellClosed(closed);
    if (earlierIds.length > 0 && !isSameScope(sent, sources.peek())) notifications.info('처음 고른 범위로 다시 실행합니다', { detail: '지금 입력창 위에 고른 것과 다릅니다. 지금 고른 것으로 하려면 새로 보내세요' });
    return sent;
  }
  private tellClosed(closed: readonly OpenPage[]): void {
    if (closed.length > 0) this.services.notifications.info('처음에 고른 웹 탭이 닫혀 있어 빼고 실행합니다', { detail: closed.map(({ title, address }) => title || address).join(', ') });
  }
  /** 앞서 고친 것에 대한 사람의 답. 한 번 꺼내면 알린 것이 되므로, 다시 시킬 때는 앞의 일에 넘겼던 것도 함께 넘긴다 */
  private async readReviews(): Promise<ReviewSummary[]> {
    const { outcomes } = this.services;
    const { jobIds, earlierIds } = this.input;
    const told = await this.readTold(earlierIds);
    return mergeReviews([...told, ...(await outcomes.take(jobIds))]);
  }
  private async readTold(earlierIds: readonly TaskId[]): Promise<ReviewSummary[]> {
    for (const taskId of earlierIds) {
      // 시작도 못 하고 끝난 일은 기록이 없다
      const found = await this.services.workbench.call(GetRun, { taskId }).catch(() => null);
      if (found) return found.run.request.previousReview;
    }
    return [];
  }

  private listen(): void {
    const { workbench, agent, tasks } = this.services;
    this.listening.add(
      tasks.onDidAct((activity) => {
        if (activity.taskId !== this.taskId || !isTopLevel(activity)) return;
        const { callId, command: name } = activity;
        if (!this.calls.has(callId)) {
          this.calls.add(callId);
          this.events.push({ type: 'tool_call', callId, name, input: null });
        }
        if (isEnded(activity)) this.events.push({ type: 'tool_result', callId, name, result: toToolRecord(activity).status === 'failed' ? { ok: false, error: activity.reason ?? '' } : { ok: true, output: null } });
      }),
    );
    this.listening.add(
      agent.on(AgentProgressed, ({ progress: { taskId, agentId, kind, text, error } }) => {
        if (taskId !== this.taskId || agentId !== 'main') return;
        if (kind === 'text' || kind === 'result') this.events.push({ type: 'text', delta: text ?? '' });
        else if (kind === 'thinking') this.events.push({ type: 'reasoning', delta: text ?? '' });
        else if (kind === 'done') void this.end('done', { type: 'done' });
        else if (kind === 'stopped') void this.end('stopped', { type: 'error', code: 'cancelled', message: '' });
        else if (kind === 'failed') void this.fail(error ? AppError.from(error) : new AppError('io_error', '까닭을 알 수 없습니다'));
      }),
    );
    this.listening.add(workbench.on(TaskEnded, ({ taskId, how }) => taskId === this.taskId && how === 'cut' && void this.fail(new AppError('io_error', '에이전트가 갑자기 꺼졌습니다'), true)));
  }

  private fail(error: unknown, alreadyEnded = false): Promise<void> {
    if (alreadyEnded) this.begun = false;
    const { code, message, hint } = AppError.from(error);
    return this.end('failed', { type: 'error', code: code === 'cancelled' ? 'cancelled' : code, message: hint ? `${message}. ${hint}` : message });
  }
  /** 끝은 한 번만. 본체에 먼저 적고 나서 화면에 알린다 */
  private async end(how: 'done' | 'stopped' | 'failed', event: AgentUiEvent | null): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    this.listening.dispose();
    try {
      if (this.begun) await this.endHost(how);
      else if (this.input.extra.resume === null) await this.services.workbench.call(DiscardSnapshots, { taskId: this.taskId });
    } catch (error) {
      onUnexpectedError(error);
    }
    if (event) this.events.push(event);
    this.events.close();
  }
  private async endHost(how: 'done' | 'stopped' | 'failed'): Promise<void> {
    await this.services.workbench.call(EndTask, { taskId: this.taskId, how });
  }

  cancel(): void {
    if (this.ended) return;
    // 이미 끝난 일이면 없다고 답한다
    if (this.invoked) void this.services.agent.call(CancelAgent, { taskId: this.taskId }).catch(() => undefined);
    void this.end('stopped', null);
  }
  async add(text: string, context: Addition['context'] = []): Promise<void> {
    if (!this.invoked || this.ended) throw new AppError('cancelled', '이미 끝난 일입니다');
    await this.services.agent.call(AddMessage, { taskId: this.taskId, addition: { id: createId('addition'), text, when: 'now', context } });
  }
}
