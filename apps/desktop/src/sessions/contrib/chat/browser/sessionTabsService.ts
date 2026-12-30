import type { CompletionConfirmState, ConversationList, ConversationSummary } from 'agent-ui';
import type { ConversationId, Target, Uri } from 'contracts';
import { z } from 'zod';
import { Debouncer } from '../../../../base/common/async';
import { Disposable, DisposableStore, toDisposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { baseName, isInside, movedPath, withoutExtension } from '../../../../base/common/path';
import { followAnchor, locate, quoteAt } from '../../../../editor/common/anchors';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IQuickAskService } from '../../../../platform/quickAsk/common/quickAsk';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { ILayoutService } from '../../../../workbench/browser/layout';
import { IReviewService } from '../../../../workbench/contrib/review/common/review';
import { OpenDocument } from '../../../../workbench/services/editor/common/editorService';
import { IFileService } from '../../../../workbench/services/files/common/fileService';
import { ITextFileService } from '../../../../workbench/services/textfile/common/textfiles';
import { IAskService } from '../../../services/asks/common/asks';
import { IJobOutcomes } from '../../../services/jobOutcomes/common/jobOutcomes';
import { CHAT_VIEW } from '../common/chat';
import { IChatService } from '../common/chatService';
import { inlineMetaOf, isInline, toInlineSession, type InlineSession } from '../common/inlineSession';
import { closeTab, frontOf, ISessionTabs, MAIN_TAB, NO_TABS, previousTab, showTab, type TabsState } from '../common/sessionTabs';

const VIEW_STATE = 'chatTabs';
const ABOVE = 6;
const withoutSpace = (text: string): string => text.replace(/\s+/g, '');
const Saved = z.object({ open: z.array(z.string()), front: z.string() });

class SessionTabs extends Disposable implements ISessionTabs {
  readonly tabs = new ObservableValue<TabsState>(NO_TABS);
  readonly sessions = new ObservableValue<readonly InlineSession[]>([]);
  readonly confirm = new ObservableValue<CompletionConfirmState | null>(null);
  private readonly watching = this.register(new DisposableStore());
  /** 탭을 되살린 목록. 되살리기 전에는 화면 상태를 덮지 않는다 */
  private restored: ConversationList | null = null;
  private readonly lost = new Set<ConversationId>();
  /** 새로 넣은 글의 자리. 파일의 글에 아직 없으면 들어올 때까지 기다린다 */
  private readonly arriving = new Map<ConversationId, Target>();
  private readonly checking = this.register(new Debouncer(150));

  constructor(
    private readonly chat: IChatService,
    private readonly outcomes: IJobOutcomes,
    private readonly asks: IAskService,
    private readonly reviews: IReviewService,
    private readonly layout: ILayoutService,
    private readonly texts: ITextFileService,
    private readonly commands: ICommandService,
    files: IFileService,
    quickAsk: IQuickAskService,
    private readonly telemetry?: ITelemetryService,
  ) {
    super();
    this.register(chat.list.onDidChange(() => this.follow()));
    this.register(layout.restored.onDidChange(() => this.refresh()));
    this.register(outcomes.pending.onDidChange(() => this.refresh()));
    this.register(asks.pending.onDidChange(() => this.refresh()));
    this.register(texts.onDidChange(({ uri, text, previous }) => this.followText(uri, previous, text)));
    this.register(
      quickAsk.onDidMove(({ workId, place }) => {
        const own = this.inlineIn((uri) => uri === place.uri).find(({ id }) => chat.jobsOf(id).includes(workId));
        const text = place.uri === null ? undefined : texts.get(place.uri)?.text;
        if (!own || text === undefined) return;
        this.arriving.set(own.id, place);
        this.settleArriving(own, text);
      }),
    );
    this.register(files.onDidMove(({ from, to }) => this.followMove(from, to)));
    this.follow();
  }

  // ── 목록을 따라간다
  private follow(): void {
    this.watching.clear();
    this.lost.clear();
    this.arriving.clear();
    this.confirm.set(null);
    this.restored = null;
    const list = this.chat.list.get();
    if (list) this.watching.add(toDisposable(list.subscribe(() => this.refresh())));
    else this.tabs.set(NO_TABS);
    this.refresh();
  }
  private refresh(): void {
    const list = this.chat.list.get();
    if (!list) return this.sessions.set([]);
    if (this.restored !== list && this.layout.restored.get()) {
      this.restored = list;
      this.restore(list);
    }
    const { items, currentId } = list.getState();
    const byId = new Map(items.map((item) => [item.id, item]));
    const current = byId.get(currentId);
    let next = this.tabs.get();
    // 지웠거나 완료한 것은 탭에서도 빠진다. 완료한 것을 이력에서 열어 보는 동안은 둔다
    for (const id of next.open) if (id !== currentId && (byId.get(id)?.archived ?? true)) next = closeTab(next, id);
    if (current) next = showTab(next, isInline(current) ? current.id : MAIN_TAB);
    if (next !== this.tabs.get()) {
      this.tabs.set(next);
      if (this.restored === list) this.layout.setViewState(VIEW_STATE, { open: [...next.open], front: frontOf(next) });
    }
    const waiting = this.outcomes.pending.get();
    const asking = new Set(this.asks.pending.get().map(({ taskId }) => taskId));
    this.sessions.set(
      items
        .filter((item) => isInline(item) && (!item.archived || next.open.includes(item.id)))
        .flatMap((item) => toInlineSession(item, {
          isAsking: asking.size > 0 && this.chat.jobsOf(item.id).some((jobId) => asking.has(jobId)),
          waiting: countOf(waiting.filter(({ sessionId }) => sessionId === item.id)),
          isLost: this.lost.has(item.id),
        }) ?? []),
    );
  }
  private restore(list: ConversationList): void {
    const saved = Saved.safeParse(this.layout.viewState(VIEW_STATE)).data;
    if (!saved) return;
    const known = new Map(list.getState().items.map((item) => [item.id, item]));
    const open = saved.open.filter((id) => {
      const item = known.get(id);
      return item && isInline(item) && !item.archived;
    });
    this.tabs.set({ open, seen: [MAIN_TAB] });
    if (open.includes(saved.front)) list.open(saved.front);
  }

  // ── 자리를 따라간다
  private inlineIn(isOwn: (uri: Uri) => boolean): ConversationSummary[] {
    return (this.chat.list.get()?.getState().items ?? []).filter((item) => isInline(item) && item.targetUri !== '' && isOwn(item.targetUri));
  }
  private followText(uri: Uri, previous: string, text: string): void {
    const list = this.chat.list.get();
    const own = this.inlineIn((each) => each === uri);
    if (own.length === 0) return;
    const startedAt = performance.now();
    for (const item of own) {
      const { id } = item;
      const meta = inlineMetaOf(item);
      if (!meta?.place || this.settleArriving(item, text)) continue;
      const anchor = followAnchor(uri, previous, text, meta.place.anchor);
      if (anchor !== meta.place.anchor) list?.update(id, { metadata: { ...meta, place: { ...meta.place, anchor } } });
    }
    this.telemetry?.observe('features.sessions.follow', performance.now() - startedAt, { about: { sessions: own.length, chars: text.length } });
    this.checking.schedule(() => this.check(uri));
  }
  /** 똑같은 글이 다른 곳에도 있을 수 있어 앞의 글까지 맞을 때만 옮긴다 */
  private settleArriving(item: ConversationSummary, text: string): boolean {
    const place = this.arriving.get(item.id);
    const meta = inlineMetaOf(item);
    if (!place?.uri || place.anchor?.kind !== 'quote' || !meta) return false;
    const span = locate(place.uri, text, place.anchor);
    // 편집기의 글과 파일의 글은 문단 사이의 줄 수가 다르다
    const above = withoutSpace(place.anchor.prefix).slice(-ABOVE);
    if (!span || !withoutSpace(text.slice(Math.max(0, span.start - ABOVE * 8), span.start)).endsWith(above)) return false;
    this.arriving.delete(item.id);
    this.chat.list.get()?.update(item.id, { metadata: { ...meta, place: { ...place, anchor: quoteAt(text, span) } } });
    return true;
  }
  /** 시킨 글이 아직 있는지. 넣기 전의 새 글은 잠깐 없을 수 있어 잠잠해진 뒤에 본다 */
  private check(uri: Uri): void {
    const text = this.texts.get(uri)?.text;
    if (text === undefined) return;
    let isChanged = false;
    for (const item of this.inlineIn((each) => each === uri)) {
      const anchor = inlineMetaOf(item)?.place?.anchor;
      const isLost = Boolean(anchor) && item.phase === 'idle' && locate(uri, text, anchor!) === null;
      if (isLost === this.lost.has(item.id)) continue;
      isChanged = true;
      if (isLost) this.lost.add(item.id);
      else this.lost.delete(item.id);
    }
    if (isChanged) this.refresh();
  }
  private followMove(from: Uri, to: Uri): void {
    const list = this.chat.list.get();
    for (const item of this.inlineIn((uri) => isInside(uri, from))) {
      const uri = movedPath(item.targetUri, from, to);
      const meta = inlineMetaOf(item);
      list?.update(item.id, { targetUri: uri, ...(meta?.place && { metadata: { ...meta, place: { ...meta.place, uri, label: withoutExtension(baseName(uri)) } } }) });
    }
  }

  // ── 사람이 하는 것
  open(id: ConversationId): void {
    this.layout.showView(CHAT_VIEW);
    this.chat.list.get()?.open(id);
  }
  select(key: string): void {
    if (key === MAIN_TAB) this.chat.showMain();
    else this.chat.list.get()?.open(key);
  }
  close(key: string): void {
    const isFront = frontOf(this.tabs.get()) === key;
    const next = closeTab(this.tabs.get(), key);
    this.tabs.set(next);
    if (isFront) this.select(frontOf(next));
    else this.layout.setViewState(VIEW_STATE, { open: [...next.open], front: frontOf(next) });
  }
  back(): void {
    const key = previousTab(this.tabs.get());
    if (key !== null) this.select(key);
  }
  async reveal(id: ConversationId): Promise<void> {
    const place = this.sessions.get().find((session) => session.id === id)?.meta.place;
    if (place) await this.commands.run(OpenDocument, { target: place });
  }

  async complete(id: ConversationId): Promise<void> {
    const item = this.chat.list.get()?.getState().items.find((each) => each.id === id);
    if (!item) return;
    if (!isInline(item)) return this.chat.list.get()?.archive(id);
    const count = countOf((await this.outcomes.readPending()).filter(({ sessionId }) => sessionId === id));
    if (count > 0) this.confirm.set({ sessionKey: id, title: item.title, reviewCount: count });
    else this.finish(id);
  }
  /** 승인을 기다리는 것은 남긴다. 하나씩 보고 정해야 한다 */
  async completeHere(uri: Uri): Promise<void> {
    const waiting = new Set((await this.outcomes.readPending()).map(({ sessionId }) => sessionId));
    for (const { id, status } of this.sessions.get().filter((session) => session.uri === uri && session.isMarked)) {
      if (!waiting.has(id) && status !== 'running' && status !== 'awaiting_approval') this.finish(id);
    }
  }
  async settle(choice: 'keep' | 'discard' | 'cancel'): Promise<void> {
    const id = this.confirm.get()?.sessionKey;
    if (id === undefined) return;
    this.confirm.set(null);
    if (choice === 'cancel') return;
    if (choice === 'discard') {
      this.chat.list.get()?.get(id).cancel();
      for (const { uri, hunkIds } of (await this.outcomes.readPending()).filter(({ sessionId }) => sessionId === id)) await this.revert(uri, hunkIds);
    }
    this.finish(id);
  }
  /** 열지 않은 문서도 되돌린다 */
  private async revert(uri: Uri, hunkIds: string[]): Promise<void> {
    const reference = await this.texts.acquire(uri);
    try {
      await this.reviews.revert({ uri, hunkIds });
    } finally {
      reference.dispose();
    }
  }
  private finish(id: ConversationId): void {
    const list = this.chat.list.get();
    if (!list) return;
    list.get(id).cancel();
    this.close(id);
    list.archive(id);
  }
}
const countOf = (pending: readonly { hunkIds: readonly string[] }[]): number => new Set(pending.flatMap(({ hunkIds }) => hunkIds)).size;
registerSingleton(ISessionTabs, SessionTabs, [IChatService, IJobOutcomes, IAskService, IReviewService, ILayoutService, ITextFileService, ICommandService, IFileService, IQuickAskService, ITelemetryService]);
