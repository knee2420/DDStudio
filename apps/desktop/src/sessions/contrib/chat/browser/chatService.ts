import { createConversation, createConversationList, type AgentPort, type Conversation, type ConversationList, type RunContext, type SavedConversation } from 'agent-ui';
import type { CallId, ConversationId, ConversationInfo, Limits, TaskId } from 'contracts';
import { z } from 'zod';
import { Sequencer } from '../../../../base/common/async';
import { onUnexpectedError } from '../../../../base/common/event';
import { createId } from '../../../../base/common/ids';
import { Disposable, DisposableStore, toDisposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { CancelAgent } from '../../../../platform/agentHost/common/agentHost';
import { EndTask } from '../../../../platform/agentTasks/common/agentTasks';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IAgentChannel, IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { ILifecycleService } from '../../../../platform/lifecycle/common/lifecycle';
import { ILayoutService } from '../../../../workbench/browser/layout';
import { IReviewService } from '../../../../workbench/contrib/review/common/review';
import { IVersionsService } from '../../../../workbench/contrib/versions/common/versions';
import { IEditorService } from '../../../../workbench/services/editor/common/editorService';
import { ITextFileService } from '../../../../workbench/services/textfile/common/textfiles';
import { IWorkspaceService } from '../../../../workbench/services/workspace/common/workspace';
import { AgentRunningKey } from '../../../common/contextkeys';
import { AppendConversation, ListConversations, LoadConversation, RemoveConversation, RenameConversation } from '../../../services/conversations/common/conversations';
import { IContextSourcesService } from '../../../browser/contextSources';
import { ADAPTER_COMMANDS, ITaskViewService } from '../../../services/tasks/common/tasks';
import { IChatService, IComposerContext, SentExtra, type CurrentTask, type SendOptions } from '../common/chatService';
import { encodeMessage, historyOf, restoreConversation } from '../common/conversationCodec';
import { AgentRun, type AgentRunServices } from './agentRun';

const VIEW_STATE = 'chat';
const ViewState = z.object({ permission: SentExtra.shape.permission.default('ask'), archived: z.array(z.string()).default([]) });

class ChatService extends Disposable implements IChatService {
  readonly list = new ObservableValue<ConversationList | null>(null);
  readonly current = new ObservableValue<CurrentTask | null>(null);
  readonly options = new ObservableValue<SendOptions>({ permission: 'ask' });
  private readonly services: AgentRunServices;
  /** 대화마다 하나씩만 돈다 */
  private readonly runs = new Map<ConversationId, AgentRun>();
  /** 메시지마다 어느 일의 것인지 */
  private readonly tasksOf = new Map<ConversationId, Map<string, TaskId>>();
  private readonly saving = new Sequencer();
  private readonly pending = new Set<Promise<unknown>>();
  private readonly removed = new Set<ConversationId>();
  /** 지금 폴더의 대화에 걸어 둔 것 */
  private readonly opened = this.register(new DisposableStore());

  constructor(
    private readonly workbench: IContractChannel,
    agent: IContractChannel,
    private readonly tasks: ITaskViewService,
    texts: ITextFileService,
    editors: IEditorService,
    reviews: IReviewService,
    versions: IVersionsService,
    private readonly context: IComposerContext,
    private readonly sources: IContextSourcesService,
    private readonly layout: ILayoutService,
    private readonly keys: IContextKeyService,
    workspaces: IWorkspaceService,
    lifecycle: ILifecycleService,
  ) {
    super();
    this.services = { workbench, agent, tasks, texts, editors, reviews, versions };
    this.register(workspaces.onDidOpen(() => void this.open().catch(onUnexpectedError)));
    this.register(workspaces.onWillLeave(() => this.leave()));
    this.register(workspaces.addLeaveWarning(() => (this.list.get()?.getState().items.some((item) => item.phase !== 'idle') ? '에이전트가 하고 있는 일이 있습니다. 지금 가면 그 일은 멈춥니다. 여기까지 한 것은 대화에 남습니다.' : null)));
    this.register(
      lifecycle.onWillClose(async () => {
        await this.leave();
        return true;
      }),
    );
    this.register(this.layout.restored.onDidChange((restored) => restored && this.readViewState()));
  }

  // ── 폴더가 열리고 닫힐 때
  private async open(): Promise<void> {
    this.opened.clear();
    this.list.set(null);
    this.readViewState();
    const { conversations } = await this.workbench.call(ListConversations, {});
    this.start(conversations);
  }
  private start(conversations: readonly ConversationInfo[]): void {
    const known = new Set(conversations.map(({ conversationId }) => conversationId));
    const { archived } = this.viewState();
    const list = createConversationList({
      createId: () => createId('chat'),
      saved: conversations.map(({ conversationId: id, title }) => ({ id, title, archived: archived.includes(id) })),
      load: (id) => this.createConversation(id, known.has(id)),
    });
    const wrapped = this.persisting(list, known);
    this.opened.add(toDisposable(list.subscribe(() => this.follow(list))));
    this.follow(list);
    this.list.set(wrapped);
  }
  /** 목록에서 고친 것을 본체와 화면 상태에도 남긴다 */
  private persisting(list: ConversationList, known: ReadonlySet<ConversationId>): ConversationList {
    const isSaved = (id: ConversationId) => known.has(id) || (this.tasksOf.get(id)?.size ?? 0) > 0;
    const archive = (id: ConversationId, on: boolean) => this.patchViewState({ archived: [...this.viewState().archived.filter((each) => each !== id), ...(on ? [id] : [])] });
    return {
      ...list,
      rename: (id, title) => {
        list.rename(id, title);
        if (title.trim() && isSaved(id)) this.keep(id, () => this.workbench.call(RenameConversation, { conversationId: id, title: title.trim() }));
      },
      archive: (id) => {
        list.archive(id);
        archive(id, true);
      },
      unarchive: (id) => {
        list.unarchive(id);
        archive(id, false);
      },
      remove: (id) => {
        this.removed.add(id);
        list.remove(id);
        archive(id, false);
        if (isSaved(id)) this.keep(id, () => this.workbench.call(RemoveConversation, { conversationId: id }));
      },
    };
  }
  /** 하던 일을 멈추고, 남길 것을 다 남긴다 */
  private async leave(): Promise<void> {
    const list = this.list.get();
    if (list) for (const run of this.runs.values()) run.cancel();
    this.runs.clear();
    this.opened.clear();
    while (this.pending.size > 0) await Promise.allSettled([...this.pending]);
    this.list.set(null);
    this.current.set(null);
    this.sources.open(null);
    this.keys.set(AgentRunningKey, false);
  }

  // ── 대화 하나
  private createConversation(id: ConversationId, isSaved: boolean): Conversation {
    // 되살린 것은 이미 보관되어 있다
    const written = new Set<string>();
    const saved = isSaved
      ? this.restore(id).then((restored) => {
          for (const message of restored.tree) written.add(message.id);
          return restored;
        })
      : undefined;
    saved?.catch(onUnexpectedError);
    const port: AgentPort = {
      run: (prompt, context) => this.run(id, prompt, context),
      steer: ({ text, extra }) => {
        const run = this.runs.get(id);
        if (!run) return Promise.reject(new AppError('not_found', '하고 있는 일이 없습니다'));
        return run.add(text, SentExtra.safeParse(extra).data?.context);
      },
    };
    const conversation = createConversation(port, saved);
    this.opened.add(
      toDisposable(
        conversation.subscribe(() => {
          const { tree, loading } = conversation.getState();
          if (loading) return;
          for (const message of tree) {
            if (written.has(message.id) || (message.role === 'assistant' && !message.end)) continue;
            written.add(message.id);
            if (this.removed.has(id)) continue;
            const encoded = encodeMessage(message, this.tasksOf.get(id)?.get(message.id) ?? null, Date.now());
            this.keep(id, () => this.workbench.call(AppendConversation, { conversationId: id, messages: [encoded] }));
          }
          this.follow(this.list.get());
        }),
      ),
    );
    return conversation;
  }
  private async restore(id: ConversationId): Promise<SavedConversation> {
    const { messages } = await this.workbench.call(LoadConversation, { conversationId: id });
    const taskIds = [...new Set(messages.flatMap((message) => message.taskId ?? []))];
    const views = await Promise.all(taskIds.map((taskId) => this.tasks.load(taskId).catch(() => null)));
    const { saved, tasks, cut } = restoreConversation(messages, views.flatMap((view) => view?.activities ?? []));
    this.tasksOf.set(id, tasks);
    if (cut) {
      // 창만 새로 열려서 일이 아직 돌고 있으면 멈춘다. 지켜보는 곳 없이 돌게 두지 않는다
      if (this.isRunning(cut.taskId)) {
        await this.services.agent.call(CancelAgent, { taskId: cut.taskId }).catch(() => undefined);
        await this.workbench.call(EndTask, { taskId: cut.taskId, how: 'stopped' }).catch(onUnexpectedError);
      }
      await this.workbench.call(AppendConversation, { conversationId: id, messages: [encodeMessage(cut.message, cut.taskId, Date.now())] });
    }
    return saved;
  }
  private isRunning(taskId: TaskId): boolean {
    const status = this.tasks.viewOf(taskId).get().run?.status;
    return status === 'working' || status === 'waiting';
  }
  private run(id: ConversationId, prompt: string, context: RunContext): ReturnType<AgentPort['run']> {
    const given = SentExtra.safeParse(context.extra).data ?? { ...this.takeOptions(), context: [] };
    const extra = { ...given, sent: given.sent ?? this.sources.take() };
    const quoted = context.quote ? `> ${context.quote.text.replaceAll('\n', '\n> ')}\n\n${prompt}` : prompt;
    const run = new AgentRun(this.services, { conversationId: id, prompt: quoted, extra, history: historyOf(context.history, (callId) => this.isByModel(callId)) });
    this.runs.set(id, run);
    const tasks = this.tasksOf.get(id) ?? new Map<string, TaskId>();
    this.tasksOf.set(id, tasks);
    if (!tasks.has(context.questionId)) tasks.set(context.questionId, run.taskId);
    tasks.set(context.replyId, run.taskId);
    return { events: run.events, cancel: () => run.cancel() };
  }
  /** 맡기기 전에 앱이 부른 것이 아닌지. 모르면 모델이 한 일로 본다 */
  private isByModel(callId: CallId): boolean {
    const taskId = this.tasks.taskOf(callId);
    const activity = taskId === null ? undefined : this.tasks.viewOf(taskId).get().activities.find((each) => each.callId === callId);
    return !activity || !ADAPTER_COMMANDS.has(activity.command);
  }
  /** 보고 있는 대화가 바뀌거나, 그 대화의 일이 시작되고 끝날 때 */
  private follow(list: Pick<ConversationList, 'getState' | 'current'> | null): void {
    if (!list) return;
    const { currentId: conversationId } = list.getState();
    const { messages, phase } = list.current().getState();
    const reply = messages.findLast((message) => message.role === 'assistant');
    const next: CurrentTask = { conversationId, taskId: (reply && this.tasksOf.get(conversationId)?.get(reply.id)) ?? null, running: phase !== 'idle' };
    const before = this.current.get();
    if (before && before.conversationId === next.conversationId && before.taskId === next.taskId && before.running === next.running) return;
    this.current.set(next);
    if (before?.conversationId !== conversationId) this.sources.open(conversationId);
    this.keys.set(AgentRunningKey, next.running);
  }
  /** 같은 대화의 것은 차례대로. 폴더를 떠나기 전에 모두 끝나기를 기다린다 */
  private keep(id: ConversationId, work: () => Promise<unknown>): void {
    const done = this.saving.run(id, async () => void (await work())).catch(onUnexpectedError);
    this.pending.add(done);
    void done.finally(() => this.pending.delete(done));
  }

  // ── 시키기
  private require(): Conversation {
    const list = this.list.get();
    if (!list) throw new AppError('not_found', '열린 작업 폴더가 없습니다');
    return list.current();
  }
  send(prompt: string, extra: Partial<SentExtra> = {}): void {
    const conversation = this.require();
    // 앱의 다른 곳에서 시킨 일이다. 우연히 골라 둔 글이 딸려 가지 않는다
    const base = { ...this.takeOptions(), context: this.context.take() };
    conversation.submit({ text: prompt, extra: { ...base, ...extra, context: [...base.context, ...(extra.context ?? [])] } satisfies SentExtra });
  }
  takeExtra(): SentExtra {
    return { ...this.takeOptions(), context: [...this.context.take(), ...this.context.takePicked()] };
  }
  private takeOptions(): Omit<SentExtra, 'context'> {
    return { ...this.options.get(), sent: this.sources.take(), web: null, claimId: null, resume: null, limits: null };
  }
  async addMessage(text: string): Promise<void> {
    const conversation = this.require();
    if (conversation.getState().phase === 'idle') throw new AppError('not_found', '하고 있는 일이 없습니다');
    conversation.submit({ text });
    const added = conversation.getState().queue.at(-1);
    if (added) conversation.sendQueuedNow(added.id);
  }
  cancel(): void {
    this.require().cancel();
  }
  resume(taskId: TaskId, limits: Limits | null = null): void {
    const conversation = this.require();
    if (conversation.getState().phase !== 'idle') throw new AppError('conflict', '다른 일을 하고 있습니다');
    conversation.submit({ text: '이어서 해 줘', extra: { ...this.takeOptions(), context: [], resume: taskId, limits } satisfies SentExtra });
  }
  taskOf(messageId: string): TaskId | null {
    const list = this.list.get();
    return (list && this.tasksOf.get(list.getState().currentId)?.get(messageId)) ?? null;
  }
  isLastReply(messageId: string): boolean {
    return this.list.get()?.current().getState().messages.at(-1)?.id === messageId;
  }

  // ── 남기는 것
  setOptions(change: Partial<SendOptions>): void {
    this.options.update((options) => ({ ...options, ...change }));
    this.patchViewState(change);
  }
  private viewState(): z.infer<typeof ViewState> {
    return ViewState.safeParse(this.layout.viewState(VIEW_STATE)).data ?? ViewState.parse({});
  }
  private readViewState(): void {
    const { permission } = this.viewState();
    this.options.set({ permission });
  }
  private patchViewState(change: Partial<z.infer<typeof ViewState>>): void {
    this.layout.setViewState(VIEW_STATE, { ...this.viewState(), ...change });
  }
}
registerSingleton(IChatService, ChatService, [IWorkbenchChannel, IAgentChannel, ITaskViewService, ITextFileService, IEditorService, IReviewService, IVersionsService, IComposerContext, IContextSourcesService, ILayoutService, IContextKeyService, IWorkspaceService, ILifecycleService]);
