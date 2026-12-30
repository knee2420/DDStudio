import { findMentions, isWriting } from 'comment';
import type { Anchor, Comment, CommentThread, CommentId, ThreadId, Uri } from 'contracts';
import { Debouncer } from '../../../../base/common/async';
import { onUnexpectedError } from '../../../../base/common/event';
import { createId } from '../../../../base/common/ids';
import { Disposable } from '../../../../base/common/lifecycle';
import { mapObservable, ObservableValue, type IObservable } from '../../../../base/common/observable';
import { baseName, isInside, movedPath } from '../../../../base/common/path';
import { followAnchor, lastingAnchor, locate, quoteAt } from '../../../../editor/common/anchors';
import { applyOperations } from '../../../../editor/common/editOperations';
import { isOutline } from '../../../../editor/common/editorRegistry';
import type { IDocumentView } from '../../../../editor/common/documentView';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError, isAppError } from '../../../../platform/ipc/common/appError';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { askedIn, IQuickAskService } from '../../../../platform/quickAsk/common/quickAsk';
import { IFileService } from '../../../../workbench/services/files/common/fileService';
import { ITextFileService } from '../../../../workbench/services/textfile/common/textfiles';
import { IWorkspaceService } from '../../../../workbench/services/workspace/common/workspace';
import { IWritingGuides } from '../../../services/writingGuides/common/writingGuides';
import { IMaterialService } from '../../../services/materials/common/materials';
import { createCommentRules, type CommentRules, type NewReply, type NewThread } from '../common/commentRules';
import { ICommentsService, type AnswerProgress, type CommentDraftPlace } from '../common/commentsService';
import { ListThreads, RemoveThreads, SaveThreads } from '../common/comments';
import { answerInstruction, answerPrompt, MANAGERS, readAnswer, type Manager } from '../common/managers';

const MAX_FOUND = 5;
const AROUND = 1200;

class CommentsService extends Disposable implements ICommentsService {
  readonly threads = new ObservableValue<readonly CommentThread[]>([]);
  readonly active = new ObservableValue<ThreadId | null>(null);
  readonly draft = new ObservableValue<CommentDraftPlace | null>(null);
  readonly progress = new ObservableValue<ReadonlyMap<ThreadId, AnswerProgress>>(new Map());
  private readonly rules = createCommentRules({ createId: () => createId('comment'), now: Date.now, me: '나' });
  private readonly running = new Map<ThreadId, AbortController>();
  private readonly byUri = new Map<Uri, IObservable<readonly CommentThread[]>>();
  /** 글을 따라 옮긴 자리. 치는 동안에는 저장하지 않는다 */
  private readonly moved = new Set<ThreadId>();
  private readonly saving = this.register(new Debouncer(800));

  constructor(
    private readonly channel: IContractChannel,
    workspaces: IWorkspaceService,
    private readonly texts: ITextFileService,
    files: IFileService,
    private readonly materials: IMaterialService,
    private readonly ask: IQuickAskService,
    private readonly notifications: INotificationService,
    private readonly guides: IWritingGuides,
  ) {
    super();
    this.register(workspaces.onDidOpen(() => void this.load()));
    if (workspaces.state.get().current) void this.load();
    this.register(texts.onDidChange(({ uri, text, previous }) => this.follow(uri, previous, text)));
    this.register(
      files.onDidMove(({ from, to }) => {
        const next = this.threads.get().filter(({ uri }) => isInside(uri, from)).map((thread) => ({ ...thread, uri: movedPath(thread.uri, from, to) }));
        if (next.length > 0) void this.save(next).catch(onUnexpectedError);
      }),
    );
  }

  private async load(): Promise<void> {
    this.running.forEach((each) => each.abort());
    this.running.clear();
    this.progress.set(new Map());
    this.active.set(null);
    this.draft.set(null);
    this.threads.set([]);
    try {
      const { threads } = await this.channel.call(ListThreads, {});
      this.threads.set(threads.map((thread) => this.rules.cutAnswers(thread)));
    } catch (error) {
      onUnexpectedError(error);
    }
  }

  of(uri: Uri): IObservable<readonly CommentThread[]> {
    let threads = this.byUri.get(uri);
    if (!threads) {
      let last: readonly CommentThread[] = [];
      // 다른 문서의 댓글이 바뀔 때는 같은 배열을 준다
      threads = mapObservable(this.threads, (all) => {
        const own = all.filter((thread) => thread.uri === uri);
        return own.length === last.length && own.every((thread, index) => thread === last[index]) ? last : (last = own);
      });
      this.byUri.set(uri, threads);
    }
    return threads;
  }
  setActive(threadId: ThreadId | null): void {
    this.active.set(threadId);
    if (threadId !== null) this.draft.set(null);
  }
  startDraft(view: IDocumentView, at?: { anchor: Anchor; quote: string }): void {
    const { uri } = view;
    const text = this.texts.get(uri)?.text ?? '';
    const selected = view.selection();
    this.active.set(null);
    if (at) this.draft.set({ uri, ...at });
    else this.draft.set(selected ? { uri, anchor: lastingAnchor(uri, text, selected.anchor), quote: selected.text } : { uri, anchor: null, quote: '' });
  }
  cancelDraft(): void {
    this.draft.set(null);
  }

  /** 글이 바뀌면 자리도 따라간다 */
  private follow(uri: Uri, previous: string, text: string): void {
    let isMoved = false;
    const next = this.threads.get().map((thread) => {
      const anchor = thread.uri === uri ? followAnchor(uri, previous, text, thread.anchor) : thread.anchor;
      if (anchor === thread.anchor) return thread;
      isMoved = true;
      this.moved.add(thread.threadId);
      return { ...thread, anchor };
    });
    if (!isMoved) return;
    this.threads.set(next);
    this.saving.schedule(async () => {
      const moved = this.threads.get().filter(({ threadId }) => this.moved.has(threadId));
      this.moved.clear();
      if (moved.length > 0) await this.channel.call(SaveThreads, { threads: moved });
    });
  }

  private find(threadId: ThreadId): CommentThread {
    const thread = this.threads.get().find((each) => each.threadId === threadId);
    if (!thread) throw new AppError('not_found', '이미 지워진 댓글입니다');
    return thread;
  }
  /** 저장이 되어야 화면에도 바뀐다. 요금제에 막히면 쓰던 글이 그대로 남는다 */
  private async save(changed: readonly CommentThread[]): Promise<void> {
    await this.channel.call(SaveThreads, { threads: [...changed] });
    const byId = new Map(changed.map((thread) => [thread.threadId, thread]));
    const kept = this.threads.get().map((thread) => byId.get(thread.threadId) ?? thread);
    const known = new Set(kept.map((thread) => thread.threadId));
    this.threads.set([...kept, ...changed.filter((thread) => !known.has(thread.threadId))]);
  }

  async open(thread: NewThread): Promise<CommentThread> {
    const opened = this.rules.openThread(thread);
    await this.save([opened]);
    this.draft.set(null);
    this.active.set(opened.threadId);
    this.callManager(opened);
    return opened;
  }
  async reply(threadId: ThreadId, reply: NewReply): Promise<void> {
    const next = this.rules.reply(this.find(threadId), reply);
    await this.save([next]);
    this.callManager(next);
  }
  async change(threadId: ThreadId, change: (thread: CommentThread, rules: CommentRules) => CommentThread | null): Promise<void> {
    const before = this.find(threadId);
    const next = change(before, this.rules);
    if (next === null) await this.remove(threadId);
    else if (next !== before) await this.save([next]);
  }
  async resolve(threadId: ThreadId, isResolved: boolean): Promise<void> {
    await this.change(threadId, (thread, rules) => rules.setResolved(thread, isResolved));
    if (isResolved && this.active.get() === threadId) this.active.set(null);
  }
  async remove(threadId: ThreadId): Promise<void> {
    this.stop(threadId);
    await this.channel.call(RemoveThreads, { threadIds: [threadId] });
    this.threads.set(this.threads.get().filter((thread) => thread.threadId !== threadId));
    if (this.active.get() === threadId) this.active.set(null);
  }

  /** 부른 이가 있으면 그가, 매니저와 이야기하던 묶음이면 하던 이가 이어 답한다 */
  private callManager(thread: CommentThread): void {
    const last = thread.comments.at(-1);
    if (!last || last.author.kind !== 'person' || isWriting(thread)) return;
    const called = findMentions(last.text, MANAGERS)[0]?.who;
    const talking = thread.comments.findLast(({ author }) => author.kind === 'agent')?.author.role;
    const manager = called ?? MANAGERS.find(({ id }) => id === talking) ?? (last.attached.length > 0 ? MANAGERS[1] : undefined);
    if (manager) void this.answer(thread, manager, last).catch((error: unknown) => this.notifications.error(error));
  }
  private async answer(thread: CommentThread, manager: Manager, question: Comment): Promise<void> {
    const { threadId, uri } = thread;
    const { thread: asked, id } = this.rules.startAnswer(thread, { name: manager.name, role: manager.id, taskId: null });
    await this.save([asked]);
    const controller = new AbortController();
    this.running.set(threadId, controller);
    const write = async (signal: AbortSignal) => {
      this.report(threadId, { text: '작업 폴더에서 자료를 찾는 중', materials: [] });
      const attached = await Promise.all(question.attached.map((material) => this.materials.read(material)));
      const own = new Set(attached.map(({ material }) => material.uri));
      const given = [...attached, ...(await this.guides.materialsOf(uri)).filter(({ material }) => material.uri === null || !own.has(material.uri))];
      const taken = new Set(given.map(({ material }) => material.uri));
      const found = (await this.materials.find(`${question.text.replace(/@\S+(\s*매니저)?/g, '')} ${thread.quote}`, { except: uri, max: MAX_FOUND, signal })).filter(({ material }) => !taken.has(material.uri));
      const materials = [...given, ...found];
      signal.throwIfAborted();
      this.report(threadId, { text: materials.length === 0 ? '맞는 자료가 없어 글만 보고 답을 쓰는 중' : `자료 ${materials.length}개를 읽고 답을 쓰는 중`, materials: materials.map(({ material }) => material) });
      const answer = await this.ask.ask({ feature: 'comments', instruction: answerInstruction(manager), prompt: answerPrompt(asked, { title: baseName(uri), around: this.around(asked) }, materials) }, signal);
      const { dropped, ...result } = readAnswer(answer, materials);
      const text = dropped > 0 ? `${result.text}\n\n(자료에 없는 글을 근거로 든 ${dropped}개는 뺐습니다)` : result.text;
      await this.change(threadId, (now, rules) => rules.finishAnswer(now, id, { ...result, text }));
      return result.draft === null ? text : `${text}\n\n${result.draft}`;
    };
    try {
      await this.ask.work({ kind: 'ask.comment', title: question.text, session: `comment/${threadId}`, quote: thread.quote, places: [askedIn(uri, thread.anchor)], ended: (answer) => ({ summary: `${manager.name}의 답을 달았습니다`, answer }) }, write, controller.signal);
    } catch (error) {
      const problem = controller.signal.aborted || isAppError(error, 'cancelled') ? '멈췄습니다' : AppError.from(error).message;
      if (this.threads.get().some((each) => each.threadId === threadId)) await this.change(threadId, (now, rules) => rules.failAnswer(now, id, problem));
    } finally {
      if (this.running.get(threadId) === controller) this.running.delete(threadId);
      this.report(threadId, null);
    }
  }
  private around({ uri, anchor }: CommentThread): string {
    const text = this.texts.get(uri)?.text;
    if (text === undefined || isOutline(uri)) return '';
    const span = anchor && locate(uri, text, anchor);
    return span ? text.slice(Math.max(0, span.start - AROUND), span.end + AROUND) : text.slice(0, AROUND * 2);
  }
  private report(threadId: ThreadId, progress: AnswerProgress | null): void {
    const next = new Map(this.progress.get());
    if (progress) next.set(threadId, progress);
    else next.delete(threadId);
    this.progress.set(next);
  }
  stop(threadId: ThreadId): void {
    this.running.get(threadId)?.abort();
  }

  async adopt(threadId: ThreadId, commentId: CommentId): Promise<void> {
    const thread = this.find(threadId);
    const draft = thread.comments.find((comment) => comment.commentId === commentId)?.draft;
    if (!draft) throw new AppError('not_found', '본문에 넣을 글이 없는 답입니다');
    const already = thread.comments.find((comment) => comment.draft?.state === 'adopted')?.draft;
    const { anchor, replaced } = await this.put(thread, already ? { find: already.text, text: draft.text } : { find: null, text: draft.text });
    await this.change(threadId, (now, rules) => rules.adoptDraft({ ...now, anchor }, commentId, already?.replaced ?? replaced));
  }
  async withdraw(threadId: ThreadId, commentId: CommentId): Promise<void> {
    const thread = this.find(threadId);
    const draft = thread.comments.find((comment) => comment.commentId === commentId)?.draft;
    if (draft?.state !== 'adopted') return;
    const { anchor } = await this.put(thread, { find: draft.text, text: draft.replaced ?? '' });
    await this.change(threadId, (now, rules) => rules.withdrawDraft({ ...now, anchor }, commentId));
  }

  /** 댓글의 자리에 글을 넣는다. find가 있으면 앞서 넣은 그 글을 바꾼다 */
  private async put(thread: CommentThread, { find, text }: { find: string | null; text: string }): Promise<{ anchor: Anchor; replaced: string }> {
    const { uri, anchor } = thread;
    if (!anchor) throw new AppError('invalid', '문서 전체에 단 댓글의 초안은 넣을 자리가 없습니다');
    const reference = await this.texts.acquire(uri);
    try {
      const { model } = reference;
      if (isOutline(uri)) {
        if (anchor.kind !== 'node') throw new AppError('invalid', '넣을 불릿을 찾지 못했습니다');
        const replaced = find ?? thread.quote;
        model.setText(applyOperations(uri, model.text, [{ op: 'replaceText', nodeId: anchor.nodeId, find: replaced, replace: text, nth: 1 }]), { origin: 'person' });
        return { anchor, replaced };
      }
      const span = locate(uri, model.text, anchor);
      if (!span) throw new AppError('text_changed', '댓글을 단 글이 바뀌어 넣을 자리를 찾지 못했습니다');
      const own = find === null ? null : locate(uri, model.text, { kind: 'quote', exact: find, prefix: '', suffix: '' });
      if (find !== null && !own) throw new AppError('text_changed', '넣은 글을 그사이 고쳐 되돌리지 못했습니다', { hint: 'Ctrl+Z로 되돌리거나 직접 고쳐 주세요' });
      const { start, end } = own ?? span;
      const replaced = model.text.slice(start, end);
      const next = model.text.slice(0, start) + text + model.text.slice(end);
      model.setText(next, { origin: 'person' });
      // 다 빼서 글이 없으면 앞의 자리를 그대로 쓴다
      const placed = { start, end: start + text.length };
      return { anchor: next.slice(placed.start, placed.end).trim() === '' ? anchor : quoteAt(next, placed), replaced };
    } finally {
      reference.dispose();
    }
  }
}
registerSingleton(ICommentsService, CommentsService, [IWorkbenchChannel, IWorkspaceService, ITextFileService, IFileService, IMaterialService, IQuickAskService, INotificationService, IWritingGuides]);
