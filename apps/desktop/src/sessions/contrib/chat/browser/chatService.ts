import { createConversation, createConversationList, type AgentPort, type Conversation, type ConversationList, type ConversationSummary, type RunContext, type SavedConversation } from 'agent-ui';
import type { CallId, ContextItem, ConversationId, ConversationInfo, Limits, TaskId } from 'contracts';
import { z } from 'zod';
import { Debouncer, Sequencer } from '../../../../base/common/async';
import { onUnexpectedError } from '../../../../base/common/event';
import { createId } from '../../../../base/common/ids';
import { Disposable, DisposableStore, toDisposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { CancelAgent } from '../../../../platform/agentHost/common/agentHost';
import { EndTask } from '../../../../platform/agentTasks/common/agentTasks';
import { IAuthService, type AuthInfo } from '../../../../platform/auth/common/auth';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IAgentChannel, IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { ILifecycleService } from '../../../../platform/lifecycle/common/lifecycle';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { IQuickAskService, isWorkId, type StartedWork } from '../../../../platform/quickAsk/common/quickAsk';
import { ILayoutService } from '../../../../workbench/browser/layout';
import { IEditorService } from '../../../../workbench/services/editor/common/editorService';
import { ITextFileService } from '../../../../workbench/services/textfile/common/textfiles';
import { IWorkspaceService } from '../../../../workbench/services/workspace/common/workspace';
import { AgentRunningKey } from '../../../common/contextkeys';
import {
  AppendConversation,
  ListConversations,
  LoadConversation,
  RemoveConversation,
  RenameConversation,
  SearchConversations,
  UpdateConversationMeta,
} from '../../../services/conversations/common/conversations';
import { IContextSourcesService } from '../../../browser/contextSources';
import { IJobOutcomes } from '../../../services/jobOutcomes/common/jobOutcomes';
import { ADAPTER_COMMANDS, ITaskViewService } from '../../../services/tasks/common/tasks';
import { IChatService, IComposerContext, SentExtra, type CurrentTask, type SendOptions } from '../common/chatService';
import { encodeMessage, historyOf, restoreConversation, type HistoryImage } from '../common/conversationCodec';
import { contextOfPlace, inlineMetaOf, isInline, type InlineMeta } from '../common/inlineSession';
import { AgentRun, type AgentRunServices } from './agentRun';
import { EventQueue } from './eventQueue';

const VIEW_STATE = 'chat';
const ViewState = z.object({
  permission: SentExtra.shape.permission.default('ask'),
  /** 보관한 대화를 여기에 적던 때의 것. DB로 옮기고 나면 비운다 */
  archived: z.array(z.string()).optional(),
});

/** 이름이나 이메일을 고친 것은 계정이 바뀐 것이 아니다 */
const accountKeyOf = (info: AuthInfo): string => info.person?.userId ?? '';

class ChatService extends Disposable implements IChatService {
  readonly list = new ObservableValue<ConversationList | null>(null);
  readonly current = new ObservableValue<CurrentTask | null>(null);
  readonly options = new ObservableValue<SendOptions>({ permission: 'ask' });
  private readonly services: AgentRunServices;
  /** 대화마다 하나씩만 돈다 */
  private readonly runs = new Map<ConversationId, AgentRun>();
  /** 메시지마다 어느 일의 것인지 */
  private readonly tasksOf = new Map<ConversationId, Map<string, TaskId>>();
  /** 문서에서 시켜 이제 막 대화에 넣는 일 */
  private readonly starting = new Map<ConversationId, StartedWork>();
  /** 대화 목록을 받기도 전에 문서에서 시킨 일. 받으면 넣는다 */
  private early: { id: ConversationId; work: StartedWork }[] = [];
  /** 문서에서 시킨 것이라 답을 그 자리에서 보는 대화. 안 읽음으로 두지 않는다 */
  private readonly seenInPlace = new Set<ConversationId>();
  /** 자리는 글을 쓸 때마다 바뀌므로 모아서 적는다 */
  private readonly moved = new Set<ConversationId>();
  private readonly savingMeta = this.register(new Debouncer(600));
  private mainId: ConversationId | null = null;
  private isLeaving = false;
  private readonly saving = new Sequencer();
  private readonly pending = new Set<Promise<unknown>>();
  private readonly removed = new Set<ConversationId>();
  /** 지금 폴더의 대화에 걸어 둔 것 */
  private readonly opened = this.register(new DisposableStore());
  private lastAccountKey: string;
  private opening = 0;

  constructor(
    private readonly workbench: IContractChannel,
    agent: IContractChannel,
    private readonly tasks: ITaskViewService,
    texts: ITextFileService,
    editors: IEditorService,
    outcomes: IJobOutcomes,
    private readonly context: IComposerContext,
    private readonly sources: IContextSourcesService,
    private readonly layout: ILayoutService,
    private readonly keys: IContextKeyService,
    private readonly workspaces: IWorkspaceService,
    private readonly auth: IAuthService,
    lifecycle: ILifecycleService,
    asks: IQuickAskService,
    settings: ISettingsService,
    notifications: INotificationService,
  ) {
    super();
    this.services = { workbench, agent, tasks, texts, editors, outcomes, settings, sources, notifications };
    this.register(asks.followWorks((work) => this.followWork(work)));
    this.lastAccountKey = accountKeyOf(auth.info.get());
    this.register(workspaces.onDidOpen(() => void this.open().catch(onUnexpectedError)));
    this.register(
      workspaces.onWillLeave(() => {
        this.early = [];
        return this.leave();
      }),
    );
    this.register(
      auth.info.onDidChange((info) => {
        const nextKey = accountKeyOf(info);
        if (nextKey === this.lastAccountKey) return;
        this.lastAccountKey = nextKey;
        if (this.workspaces.state.get().current === null) return;
        void this.leave()
          .then(() => this.open())
          .catch(onUnexpectedError);
      }),
    );
    this.register(workspaces.addLeaveWarning(() => (this.list.get()?.getState().items.some((item) => item.phase !== 'idle') ? '에이전트가 하고 있는 일이 있습니다. 지금 가면 그 일은 멈춥니다. 여기까지 한 것은 대화에 남습니다.' : null)));
    this.register(
      lifecycle.onWillClose(async () => {
        await this.leave();
        return true;
      }),
    );
    this.register(
      this.layout.restored.onDidChange((restored) => {
        if (!restored) return;
        this.readViewState();
        this.moveArchived();
      }),
    );
  }

  // ── 폴더가 열리고 닫힐 때
  private async open(): Promise<void> {
    this.opened.clear();
    this.list.set(null);
    this.mainId = null;
    this.isLeaving = false;
    this.readViewState();
    const turn = (this.opening += 1);
    const { conversations } = await this.workbench.call(ListConversations, {});
    // 읽는 사이에 계정이나 폴더가 또 바뀌었으면 뒤의 것이 연다
    if (turn !== this.opening) return;
    this.start(conversations);
    this.moveArchived();
  }
  /** 예전에 화면 상태에 적어 둔 보관 표시를 DB로 옮긴다. 이 계정에 없는 대화의 것은 남겨 둔다 */
  private moveArchived(): void {
    const list = this.list.get();
    const { archived = [] } = this.viewState();
    if (!list || !this.layout.restored.get() || archived.length === 0) return;
    const known = new Set(list.getState().items.map(({ id }) => id));
    const own = archived.filter((id) => known.has(id));
    if (own.length === 0) return;
    for (const id of own) list.archive(id);
    this.patchViewState({ archived: archived.filter((id) => !known.has(id)) });
  }
  private start(conversations: readonly ConversationInfo[]): void {
    const known = new Set(conversations.map(({ conversationId }) => conversationId));
    const list = createConversationList({
      createId: () => createId('chat'),
      saved: conversations.map(({ conversationId: id, title, updatedAt, archived, pinned, unread, kind, parentSessionId, targetUri, metadata }) => ({
        id,
        title,
        updatedAt,
        archived,
        pinned,
        unread,
        kind,
        parentId: parentSessionId,
        targetUri,
        metadata,
      })),
      load: (id) => this.createConversation(id, known.has(id)),
    });
    const prevUnread = new Map<string, boolean>(conversations.map((c) => [c.conversationId, c.unread]));
    const wrapped = this.persisting(list, known, prevUnread);
    this.opened.add(
      toDisposable(
        list.subscribe(() => {
          this.follow(list);
          // 비활성 대화가 백그라운드에서 끝나 자동으로 unread가 true가 되면 DB에도 반영한다
          for (const item of list.getState().items) {
            const was = prevUnread.get(item.id) ?? false;
            // 표시를 지우면 이 자리로 다시 들어온다
            if (item.unread && this.seenInPlace.delete(item.id)) return list.markUnread(item.id, false);
            if (item.unread !== was) {
              prevUnread.set(item.id, item.unread);
              if (known.has(item.id) || (this.tasksOf.get(item.id)?.size ?? 0) > 0) {
                this.keep(item.id, () => this.workbench.call(UpdateConversationMeta, { conversationId: item.id, unread: item.unread }));
              }
            }
          }
        }),
      ),
    );
    this.follow(list);
    this.list.set(wrapped);
    for (const { id, work } of this.early.splice(0)) this.addWork(wrapped, id, work);
  }
  /** 목록에서 고친 것을 본체 DB에 남긴다 */
  private persisting(list: ConversationList, known: ReadonlySet<ConversationId>, prevUnread: Map<string, boolean>): ConversationList {
    const isSaved = (id: ConversationId) => known.has(id) || (this.tasksOf.get(id)?.size ?? 0) > 0;
    const persistMeta = (id: ConversationId, patch: { archived?: boolean; pinned?: boolean; unread?: boolean }) => {
      if (patch.unread !== undefined) prevUnread.set(id, patch.unread);
      if (isSaved(id)) this.keep(id, () => this.workbench.call(UpdateConversationMeta, { conversationId: id, ...patch }));
    };
    return {
      ...list,
      open: (id) => {
        const wasUnread = list.getState().items.find((each) => each.id === id)?.unread ?? false;
        list.open(id);
        if (wasUnread) persistMeta(id, { unread: false });
      },
      update: (id, patch) => {
        list.update(id, patch);
        this.moved.add(id);
        this.savingMeta.schedule(() => this.saveMeta(list, isSaved));
      },
      rename: (id, title) => {
        list.rename(id, title);
        if (title.trim() && isSaved(id)) this.keep(id, () => this.workbench.call(RenameConversation, { conversationId: id, title: title.trim() }));
      },
      pin: (id, pinned) => {
        list.pin(id, pinned);
        persistMeta(id, { pinned });
      },
      markUnread: (id, unread) => {
        list.markUnread(id, unread);
        persistMeta(id, { unread });
      },
      archive: (id) => {
        list.archive(id);
        persistMeta(id, { archived: true });
      },
      unarchive: (id) => {
        list.unarchive(id);
        persistMeta(id, { archived: false });
      },
      remove: (id) => {
        this.removed.add(id);
        prevUnread.delete(id);
        list.remove(id);
        if (isSaved(id)) this.keep(id, () => this.workbench.call(RemoveConversation, { conversationId: id }));
      },
    };
  }
  private saveMeta(list: Pick<ConversationList, 'getState'>, isSaved: (id: ConversationId) => boolean): void {
    for (const { id, targetUri, metadata } of list.getState().items) {
      if (!this.moved.has(id) || !isSaved(id)) continue;
      this.moved.delete(id);
      this.keep(id, () => this.workbench.call(UpdateConversationMeta, { conversationId: id, targetUri, metadata }));
    }
  }
  /** 하던 일을 멈추고, 남길 것을 다 남긴다 */
  private async leave(): Promise<void> {
    this.opening += 1;
    // 여기서 멈춘 것은 사람이 멈춘 것이 아니라 끊긴 것이다
    this.isLeaving = true;
    const list = this.list.get();
    // 대화를 멈춰야 그때까지 쓴 답이 끝난 말이 되어 저장된다
    for (const { id, phase } of list?.getState().items ?? []) if (phase !== 'idle') list?.get(id).cancel();
    for (const run of this.runs.values()) run.cancel();
    this.runs.clear();
    await this.savingMeta.flush();
    this.opened.clear();
    while (this.pending.size > 0) await Promise.allSettled([...this.pending]);
    this.list.set(null);
    this.current.set(null);
    this.starting.clear();
    this.seenInPlace.clear();
    this.moved.clear();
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
            const item = this.itemOf(id);
            const about = item && isInline(item) ? { kind: 'inline' as const, targetUri: item.targetUri, metadata: item.metadata } : {};
            this.keep(id, () => this.workbench.call(AppendConversation, { conversationId: id, messages: [encoded], ...about }));
          }
          this.noteState(id, conversation);
          this.follow(this.list.get());
        }),
      ),
    );
    return conversation;
  }
  private async restore(id: ConversationId): Promise<SavedConversation> {
    const { messages } = await this.workbench.call(LoadConversation, { conversationId: id });
    const taskIds = [...new Set(messages.flatMap((message) => message.taskId ?? []))].filter((taskId) => !isWorkId(taskId));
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
    const work = this.starting.get(id);
    if (work) {
      this.starting.delete(id);
      this.assign(id, work.workId, context);
      return this.runAsked(id, work);
    }
    this.seenInPlace.delete(id);
    const given = SentExtra.safeParse(context.extra).data ?? { ...this.takeOptions(), context: this.placeOf(id) };
    const extra = { ...given, sent: given.sent ?? this.sources.take() };
    const quoted = context.quote ? `> ${context.quote.text.replaceAll('\n', '\n> ')}\n\n${prompt}` : prompt;
    const run = new AgentRun(this.services, { conversationId: id, prompt: quoted, extra, history: historyOf(context.history, (callId) => this.isByModel(callId), (callId) => this.imagesOf(callId)), jobIds: this.jobsOf(id), earlierIds: this.earlierOf(id, context) });
    this.runs.set(id, run);
    this.assign(id, run.taskId, context);
    return { events: run.events, cancel: () => run.cancel() };
  }
  /** 다시 만들거나 고쳐 보낸 것이면, 같은 자리에서 앞서 시킨 일들. 최근 것부터 */
  private earlierOf(id: ConversationId, { history }: Pick<RunContext, 'history'>): TaskId[] {
    const tree = this.list.get()?.get(id).getState().tree ?? [];
    const parentId = history.at(-1)?.id ?? null;
    const questions = new Set(tree.filter((message) => message.role === 'user' && message.parentId === parentId).map((message) => message.id));
    const tasks = this.tasksOf.get(id);
    return tree
      .filter((message) => message.role === 'assistant' && message.parentId !== null && questions.has(message.parentId))
      .flatMap((message) => tasks?.get(message.id) ?? [])
      .filter((taskId) => !isWorkId(taskId))
      .reverse();
  }
  private assign(id: ConversationId, taskId: TaskId, { questionId, replyId }: Pick<RunContext, 'questionId' | 'replyId'>): void {
    const tasks = this.tasksOf.get(id) ?? new Map<string, TaskId>();
    this.tasksOf.set(id, tasks);
    if (!tasks.has(questionId)) tasks.set(questionId, taskId);
    tasks.set(replyId, taskId);
  }

  // ── 문서에서 바로 시킨 일
  /** 시킨 일 하나를 그 자리의 세션에 넣는다. 보던 대화는 그대로 둔다 */
  private followWork(work: StartedWork): ConversationId | null {
    const list = this.list.get();
    const newId = createId('chat');
    if (list) return this.addWork(list, newId, work);
    if (this.workspaces.state.get().current === null) return null;
    this.early.push({ id: newId, work });
    return newId;
  }
  private addWork(list: ConversationList, newId: ConversationId, work: StartedWork): ConversationId {
    const place = work.places[0] ?? null;
    const key = work.session ?? null;
    const metadata: InlineMeta = { place, work: work.kind, key, state: 'running' };
    const known = key === null ? undefined : list.getState().items.find((item) => item.phase === 'idle' && !this.starting.has(item.id) && inlineMetaOf(item)?.key === key);
    const id = known?.id ?? newId;
    if (known) {
      list.update(id, { targetUri: place?.uri ?? '', metadata });
      if (known.archived) list.unarchive(id);
    } else {
      list.add({ id, title: '', archived: false, kind: 'inline', targetUri: place?.uri ?? '', metadata });
    }
    this.starting.set(id, work);
    const conversation = list.get(id);
    const send = () => void conversation.send({ text: work.title, ...(work.quote?.trim() && { quote: { messageId: '', text: work.quote } }) }).catch(onUnexpectedError);
    if (!conversation.getState().loading) send();
    else {
      const waiting = conversation.subscribe(() => {
        if (conversation.getState().loading) return;
        waiting();
        send();
      });
    }
    return id;
  }
  private runAsked(id: ConversationId, work: StartedWork): ReturnType<AgentPort['run']> {
    const events = new EventQueue();
    this.seenInPlace.add(id);
    // 새 글의 자리는 글을 따라가며 안다. 넣기 전에 옮기면 똑같은 다른 글을 가리킬 수 있다
    void work.ended.then(({ how, answer }) => {
      if (how === 'done') {
        events.push({ type: 'text', delta: answer });
        events.push({ type: 'done' });
      } else events.push({ type: 'error', code: how === 'stopped' ? 'cancelled' : 'io_error', message: answer });
      events.close();
    });
    return { events, cancel: () => work.stop() };
  }
  /** 딸린 세션이 어떻게 끝났는지 남긴다. 답도 없이 사람이 멈춘 것은 바로 접는다 */
  private noteState(id: ConversationId, conversation: Conversation): void {
    const list = this.list.get();
    const meta = this.metaOf(id);
    const { phase, tree, messages } = conversation.getState();
    const end = messages.findLast(({ role }) => role === 'assistant')?.end;
    if (!list || !meta || this.isLeaving) return;
    const state = phase !== 'idle' ? 'running' : end === 'done' ? 'done' : end === 'failed' ? 'failed' : end === 'cancelled' ? 'stopped' : null;
    if (state === null || state === meta.state) return;
    list.update(id, { metadata: { ...meta, state } });
    if (state === 'stopped' && list.getState().currentId !== id && !tree.some((message) => message.end === 'done')) list.archive(id);
  }
  private itemOf(id: ConversationId): ConversationSummary | undefined {
    return this.list.get()?.getState().items.find((item) => item.id === id);
  }
  private metaOf(id: ConversationId): InlineMeta | null {
    const item = this.itemOf(id);
    return item ? inlineMetaOf(item) : null;
  }
  /** 자리에 붙은 세션에서 이어 시키면 그 자리도 함께 간다 */
  private placeOf(id: ConversationId): ContextItem[] {
    const place = this.metaOf(id)?.place;
    return place ? [contextOfPlace(id, place)] : [];
  }
  /** 맡기기 전에 앱이 부른 것이 아닌지. 모르면 모델이 한 일로 본다 */
  private isByModel(callId: CallId): boolean {
    const taskId = this.tasks.taskOf(callId);
    const activity = taskId === null ? undefined : this.tasks.viewOf(taskId).get().activities.find((each) => each.callId === callId);
    return !activity || !ADAPTER_COMMANDS.has(activity.command);
  }
  private imagesOf(callId: CallId): HistoryImage[] {
    const taskId = this.tasks.taskOf(callId);
    const activity = taskId === null ? undefined : this.tasks.viewOf(taskId).get().activities.find((each) => each.callId === callId);
    if (!activity) return [];
    return activity.items.flatMap((item) => (item.imageId ? [{ imageId: item.imageId, label: item.label, note: item.note }] : []));
  }
  /** 보고 있는 대화가 바뀌거나, 그 대화의 일이 시작되고 끝날 때 */
  private follow(list: Pick<ConversationList, 'getState' | 'current'> | null): void {
    if (!list) return;
    const { currentId: conversationId, items } = list.getState();
    if (items.some((item) => item.id === conversationId && !isInline(item))) this.mainId = conversationId;
    const { messages, phase } = list.current().getState();
    const reply = messages.findLast((message) => message.role === 'assistant');
    const jobId = (reply && this.tasksOf.get(conversationId)?.get(reply.id)) ?? null;
    // 문서에서 바로 시킨 일은 계획도 평가도 없다
    const next: CurrentTask = { conversationId, taskId: jobId !== null && isWorkId(jobId) ? null : jobId, running: phase !== 'idle' };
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
  showMain(): void {
    const list = this.list.get();
    if (!list) return;
    const usable = list.getState().items.filter((item) => !item.archived && !isInline(item));
    const main = usable.find(({ id }) => id === this.mainId) ?? usable[0];
    if (main) list.open(main.id);
    else list.create();
  }
  jobsOf(conversationId: ConversationId): readonly TaskId[] {
    return [...new Set(this.tasksOf.get(conversationId)?.values() ?? [])];
  }
  send(prompt: string, extra: Partial<SentExtra> = {}): void {
    const list = this.list.get();
    if (list && this.metaOf(list.getState().currentId)) this.showMain();
    const conversation = this.require();
    // 앱의 다른 곳에서 시킨 일이다. 우연히 골라 둔 글이 딸려 가지 않는다
    const base = { ...this.takeOptions(), context: this.context.take() };
    conversation.submit({ text: prompt, extra: { ...base, ...extra, context: [...base.context, ...(extra.context ?? [])] } satisfies SentExtra });
  }
  takeExtra(): SentExtra {
    return { ...this.takeOptions(), context: [...this.placeOf(this.list.get()?.getState().currentId ?? ''), ...this.context.take(), ...this.context.takePicked()] };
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
  async search(query: string): Promise<ConversationId[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const { conversations } = await this.workbench.call(SearchConversations, { query: trimmed });
    return conversations.map((c) => c.conversationId);
  }
  async formatMarkdown(conversationId: ConversationId): Promise<string> {
    const list = this.list.get();
    const summary = list?.getState().items.find((item) => item.id === conversationId);
    const title = summary?.title || '새 대화';
    const loaded = await this.workbench.call(LoadConversation, { conversationId }).catch(() => null);
    const sections: string[] = [`# ${title}`];
    if (loaded) {
      for (const message of loaded.messages) {
        const texts = message.parts
          .filter((part) => part['type'] === 'text' && typeof part['text'] === 'string')
          .map((part) => String(part['text']).trim())
          .filter(Boolean);
        if (texts.length === 0) continue;
        sections.push(`## ${message.role === 'user' ? '사용자' : '에이전트'}\n\n${texts.join('\n\n')}`);
      }
    } else if (list) {
      const { messages } = list.get(conversationId).getState();
      for (const message of messages) {
        const texts = message.parts
          .filter((part): part is { type: 'text'; text: string } => part.type === 'text')
          .map((part) => part.text.trim())
          .filter(Boolean);
        if (texts.length === 0) continue;
        sections.push(`## ${message.role === 'user' ? '사용자' : '에이전트'}\n\n${texts.join('\n\n')}`);
      }
    }
    return sections.join('\n\n');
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
registerSingleton(IChatService, ChatService, [
  IWorkbenchChannel,
  IAgentChannel,
  ITaskViewService,
  ITextFileService,
  IEditorService,
  IJobOutcomes,
  IComposerContext,
  IContextSourcesService,
  ILayoutService,
  IContextKeyService,
  IWorkspaceService,
  IAuthService,
  ILifecycleService,
  IQuickAskService,
  ISettingsService,
  INotificationService,
]);
