import type { AgentUiEvent } from 'agent-ui';
import type { Addition, CallId, ConversationId, TaskId, TaskRequest } from 'contracts';
import { onUnexpectedError } from '../../../../base/common/event';
import { createId } from '../../../../base/common/ids';
import { DisposableStore } from '../../../../base/common/lifecycle';
import { AddMessage, AgentProgressed, CancelAgent, InvokeAgent, type HistoryMessage } from '../../../../platform/agentHost/common/agentHost';
import { BeginTask, EndTask, TaskEnded } from '../../../../platform/agentTasks/common/agentTasks';
import { AppError } from '../../../../platform/ipc/common/appError';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { DiscardSnapshots, SaveSnapshots } from '../../../../platform/snapshots/common/snapshots';
import { toLiveSnapshot } from '../../../../workbench/contrib/documentTools/common/liveSnapshot';
import type { IReviewService } from '../../../../workbench/contrib/review/common/review';
import type { IVersionsService } from '../../../../workbench/contrib/versions/common/versions';
import type { IEditorService } from '../../../../workbench/services/editor/common/editorService';
import type { ITextFileService } from '../../../../workbench/services/textfile/common/textfiles';
import { GetRun, type ITaskViewService } from '../../../services/tasks/common/tasks';
import { DEFAULT_LIMITS, type SentExtra } from '../common/chatService';
import { isEnded, isTopLevel, toToolRecord } from '../common/conversationCodec';

export interface AgentRunServices {
  workbench: IContractChannel;
  agent: IContractChannel;
  tasks: ITaskViewService;
  texts: ITextFileService;
  editors: IEditorService;
  reviews: IReviewService;
  versions: IVersionsService;
}
export interface AgentRunInput {
  conversationId: ConversationId;
  prompt: string;
  extra: SentExtra;
  history: HistoryMessage[];
}

/** 넣은 차례대로 나온다. 닫으면 끝난다 */
class EventQueue implements AsyncIterable<AgentUiEvent> {
  private readonly waiting: AgentUiEvent[] = [];
  private closed = false;
  private wake: () => void = () => undefined;
  push(event: AgentUiEvent): void {
    this.waiting.push(event);
    this.wake();
  }
  close(): void {
    this.closed = true;
    this.wake();
  }
  async *[Symbol.asyncIterator](): AsyncGenerator<AgentUiEvent> {
    for (;;) {
      const event = this.waiting.shift();
      if (event) yield event;
      else if (this.closed) return;
      else await new Promise<void>((resolve) => (this.wake = resolve));
    }
  }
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
    const { workbench, agent, versions } = this.services;
    const { extra, prompt, history } = this.input;
    const request = extra.resume === null ? await this.createRequest() : await this.resumeRequest();
    if (this.ended) return;
    const { allowed } = await workbench.call(BeginTask, { request });
    this.begun = true;
    if (this.ended) return this.endHost('stopped');
    this.listen();
    // 고치기 전의 모습을 남긴다. 남기지 못해도 고친 것은 승인을 거치므로 맡긴다
    if (extra.resume === null && request.permission !== 'read_only') await versions.commit(`맡기기 전 · ${prompt.slice(0, 30)}`, { author: 'agent', taskId: this.taskId }).catch(onUnexpectedError);
    if (this.isEnded()) return;
    this.invoked = true;
    await agent.call(InvokeAgent, { request: { ...request, allowed }, history });
  }
  private isEnded(): boolean {
    return this.ended;
  }

  private async createRequest(): Promise<TaskRequest> {
    const { workbench, editors, texts, reviews } = this.services;
    const { conversationId, prompt, extra } = this.input;
    const uris = [...new Set(editors.tabs.get().flatMap((tab) => tab.uri ?? []))];
    const documents = uris.flatMap((uri) => texts.get(uri) ?? []).map((model) => toLiveSnapshot(model, editors));
    const { snapshots } = await workbench.call(SaveSnapshots, { taskId: this.taskId, documents });
    const only = extra.context.filter((item) => item.role === 'material' && item.use === 'only').flatMap((item) => item.target.uri ?? []);
    return {
      taskId: this.taskId,
      conversationId,
      prompt,
      context: extra.context,
      activeDocument: editors.active.get()?.uri ?? null,
      openDocuments: uris,
      snapshotIds: snapshots.map(({ snapshotId }) => snapshotId),
      claimId: extra.claimId,
      allowed: [],
      scope: { uris: only, sourceIds: extra.context.flatMap((item) => item.target.sourceId ?? []), web: extra.web },
      permission: extra.permission,
      limits: extra.limits ?? DEFAULT_LIMITS,
      previousReview: reviews.takeSummaries(),
      resume: false,
    };
  }
  private async resumeRequest(): Promise<TaskRequest> {
    const { run } = await this.services.workbench.call(GetRun, { taskId: this.taskId });
    const { extra } = this.input;
    return { ...run.request, resume: true, limits: extra.limits ?? run.request.limits };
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
