import type { EditOperation, FindHit, Hunk, HunkId, ReviewFile, Uri } from 'contracts';
import { Debouncer, Sequencer } from '../../../../base/common/async';
import { Emitter, onUnexpectedError } from '../../../../base/common/event';
import { hashText } from '../../../../base/common/ids';
import { Disposable, toDisposable, type IDisposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { isInside, movedPath } from '../../../../base/common/path';
import { locate } from '../../../../editor/common/anchors';
import { applyOperations } from '../../../../editor/common/editOperations';
import { isMarkdown } from '../../../../editor/common/editorRegistry';
import { ensureMarkdownEngine } from '../../../../editor/common/markdownEngine';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { mergePreferring } from '../../../../platform/textMerge/common/textMerge';
import { IFileService } from '../../../services/files/common/fileService';
import { ITextFileService, type ITextFileModel } from '../../../services/textfile/common/textfiles';
import { IWorkspaceService } from '../../../services/workspace/common/workspace';
import { compareHunks, originOf, settleOrigins, type ComparedHunk, type HunkOrigin } from '../common/hunks';
import { IReviewService, ListReviews, LoadReview, SaveReview, type DocumentReview, type EditProposal, type HunkChoice, type ReviewDecision } from '../common/review';

/** 정하기 전의 모습. 되살릴 때 쓴다 */
interface Moment {
  baseline: string | null;
  text: string;
  suggestions: readonly Hunk[];
  /** 정한 바로 뒤의 글. 그 뒤에 사람이 고친 것을 지키려고 둔다 */
  settled: string;
  decided: { status: ReviewDecision['status']; hunks: readonly Hunk[] } | null;
}

/** 열린 문서 하나의 승인 대기. 글은 문서가 갖고, 여기는 그 글을 견준 것만 갖는다 */
class ReviewState implements IDisposable {
  readonly view = new ObservableValue<DocumentReview | null>(null);
  compared: ComparedHunk[] = [];
  blankChangeId: string | null = null;
  compose: ((rejected: ReadonlySet<string>) => string) | null = null;
  suggestions: readonly Hunk[] = [];
  skipped: readonly FindHit[] = [];
  readonly origins = new Map<HunkId, HunkOrigin>();
  readonly history: Moment[] = [];
  /** 새로 나온 곳에 붙일 것 */
  latest: HunkOrigin = { batchId: 'batch', taskId: 'task', alsoBy: [], reason: '', refs: [] };
  readonly refreshing = new Debouncer(200);

  constructor(
    readonly model: ITextFileModel,
    private readonly compare: typeof compareHunks,
  ) {}

  /** 글이 바뀌었으니 다시 견준다. 에이전트가 고친 것이면 누가 고쳤는지 준다 */
  refresh(by: HunkOrigin | null = null): void {
    const { baseline, text, uri } = this.model;
    const { review, hunks: found, blankChangeId } = baseline === null ? { review: null, hunks: [], blankChangeId: null } : this.compare(uri, baseline, text);
    const hunks = settleOrigins(found, this.compared, this.origins, by, this.latest);
    for (const { hunk } of hunks) this.origins.set(hunk.hunkId, originOf(hunk));
    this.compared = hunks;
    this.blankChangeId = blankChangeId;
    this.compose = review && ((rejected) => String(review.compose(rejected)));
    const all = [...hunks.map(({ hunk }) => hunk), ...this.suggestions];
    this.view.set(all.length > 0 || this.skipped.length > 0 ? { uri, before: baseline ?? text, after: text, hunks: all, skipped: this.skipped } : null);
  }
  get count(): number {
    return this.compared.length + this.suggestions.length;
  }
  toFile(): ReviewFile | null {
    if (this.count === 0) return null;
    const { uri, version, baseline, text } = this.model;
    return { uri, version, before: baseline ?? text, after: text, hunks: [...this.compared.map(({ hunk }) => hunk), ...this.suggestions], skipped: [...this.skipped] };
  }
  dispose(): void {
    this.refreshing.dispose();
  }
}

const NONE = new ObservableValue<DocumentReview | null>(null);

class ReviewService extends Disposable implements IReviewService {
  private readonly changed = this.register(new Emitter<Uri>());
  readonly onDidChange = this.changed.event;
  readonly counts = new ObservableValue<ReadonlyMap<Uri, number>>(new Map());
  readonly active = new ObservableValue<{ uri: Uri; hunkId: HunkId } | null>(null);
  private readonly states = new Map<Uri, { state: ReviewState; ready: Promise<void> }>();
  /** 문서가 열리기 전에 화면이 물어도 같은 것을 보게 한다 */
  private readonly views = new Map<Uri, ObservableValue<DocumentReview | null>>();
  private readonly decided = this.register(new Emitter<ReviewDecision>());
  readonly onDidDecide = this.decided.event;
  private readonly sequence = new Sequencer();
  private readonly keeping = new Set<(uri: Uri, text: string) => Promise<void>>();

  constructor(
    private readonly channel: IContractChannel,
    private readonly texts: ITextFileService,
    files: IFileService,
    workspaces: IWorkspaceService,
    private readonly telemetry?: ITelemetryService,
  ) {
    super();
    for (const model of texts.models) this.track(model);
    this.register(texts.onDidOpen((model) => this.track(model)));
    this.register(
      workspaces.onDidOpen(() => {
        for (const { state } of this.states.values()) state.dispose();
        this.states.clear();
        this.views.clear();
        this.active.set(null);
        void this.loadCounts().catch(onUnexpectedError);
      }),
    );
    if (workspaces.state.get().current) void this.loadCounts().catch(onUnexpectedError);
    this.register(files.onDidMove(({ from, to }) => void this.move(from, to).catch(onUnexpectedError)));
    this.register(files.onDidTrash((uris) => void Promise.all([...this.counts.get().keys()].filter((uri) => uris.some((gone) => isInside(uri, gone))).map((uri) => this.forget(uri))).catch(onUnexpectedError)));
  }

  /** 글이 길수록 오래 걸리고, 그동안 화면이 멈춘다 */
  private readonly compare: typeof compareHunks = (uri, before, after) => {
    if (!this.telemetry?.enabled) return compareHunks(uri, before, after);
    const startedAt = performance.now();
    const found = compareHunks(uri, before, after);
    this.telemetry.observe('features.review.compare', performance.now() - startedAt, { about: { chars: after.length, hunks: found.hunks.length } });
    return found;
  };
  private async loadCounts(): Promise<void> {
    const { reviews } = await this.channel.call(ListReviews, {});
    this.counts.set(new Map(reviews.map(({ uri, count }) => [uri, count])));
  }

  reviewOf(uri: Uri): ObservableValue<DocumentReview | null> {
    if (!uri) return NONE;
    let view = this.views.get(uri);
    if (!view) this.views.set(uri, (view = new ObservableValue<DocumentReview | null>(null)));
    return view;
  }

  private track(model: ITextFileModel): void {
    const state = new ReviewState(model, this.compare);
    const view = this.reviewOf(model.uri);
    state.view.onDidChange((value) => {
      view.set(value);
      this.count(model.uri, state.count);
      this.changed.fire(model.uri);
    });
    model.onDidChange(({ origin, previous, text }) => {
      if (model.baseline === null) return;
      // 사람이 고친 것은 승인할 것이 아니므로 파일에 들어갈 글에도 넣는다
      if (origin === 'person') model.setBaseline(mergePreferring(model.uri, previous, text, model.baseline, 'external'));
      if (origin === 'person' || origin === 'file') {
        state.refreshing.schedule(() => {
          state.refresh();
          return this.keepRecord(state);
        });
      }
    });
    this.states.set(model.uri, { state, ready: this.loadInto(state).catch(onUnexpectedError) });
  }

  /** 껐다 켜거나 다시 열었을 때 승인 대기를 되살린다 */
  private async loadInto(state: ReviewState): Promise<void> {
    const { model } = state;
    const [{ review }] = await Promise.all([
      this.channel.call(LoadReview, { uri: model.uri }),
      isMarkdown(model.uri) ? ensureMarkdownEngine() : Promise.resolve(),
    ]);
    if (!review || model.baseline !== null) return;
    for (const hunk of review.hunks) state.origins.set(hunk.hunkId, originOf(hunk));
    const [first] = review.hunks;
    if (first) state.latest = { ...originOf(first), refs: [] };
    state.suggestions = review.hunks.filter((hunk) => hunk.as === 'suggestion');
    state.skipped = review.skipped;
    // 그사이 파일이 바뀌었으면 바뀐 글 위에 얹는다
    const shown = mergePreferring(model.uri, review.before, review.after, model.text, 'local');
    if (shown !== model.text) {
      model.setBaseline(model.text);
      model.setText(shown, { origin: 'review' });
    }
    state.refresh();
    this.count(model.uri, state.count);
  }

  /** 문서를 잡고 일한다. 닫힌 문서도 된다 */
  private async withState<T>(uri: Uri, work: (state: ReviewState) => Promise<T>): Promise<T> {
    if (isMarkdown(uri)) await ensureMarkdownEngine();
    const reference = await this.texts.acquire(uri);
    try {
      return await this.sequence.run(uri, async () => {
        const entry = this.states.get(uri)!;
        await entry.ready;
        await entry.state.refreshing.flush();
        return work(entry.state);
      });
    } finally {
      reference.dispose();
    }
  }

  async includeSkipped(uri: Uri, hitIds: readonly string[]): Promise<Hunk[]> {
    const { text, origin, operations } = await this.withState(uri, async (state) => {
      const chosen = state.skipped.filter((hit) => hitIds.includes(hit.hitId) && hit.replacement !== null);
      if (chosen.length === 0) throw new AppError('not_found', '바꿀 새 글이 없는 자리입니다');
      return {
        text: state.model.text,
        origin: state.latest,
        operations: chosen.map(({ target, text: find, replacement, nth }): EditOperation => {
          if (target.anchor?.kind !== 'node') throw new AppError('text_changed', '찾은 뒤에 글이 바뀌었습니다');
          return { op: 'replaceText', nodeId: target.anchor.nodeId, find, replace: replacement!, nth };
        }),
      };
    });
    const hunks = await this.propose({ uri, text: applyOperations(uri, text, operations), ...origin, reason: '건너뛴 곳도 바꿈' });
    await this.withState(uri, async (state) => {
      state.skipped = state.skipped.filter((hit) => !hitIds.includes(hit.hitId));
      state.refresh();
      await this.keepRecord(state);
    });
    return hunks;
  }

  propose({ uri, text, taskId, batchId, reason, refs = [], suggestions = [], skipped = [], keep = false }: EditProposal): Promise<Hunk[]> {
    return this.withState(uri, async (state) => {
      const { model } = state;
      const before = { baseline: model.baseline, text: model.text, suggestions: state.suggestions, skipped: state.skipped, latest: state.latest };
      const known = new Set(state.compared.map(({ hunk }) => hunk.hunkId));
      state.latest = { taskId, alsoBy: [], batchId, reason, refs: [...refs] };
      const added = suggestions.map((suggestion, index): Hunk => ({
        hunkId: `hunk_${hashText(`${batchId}\n${index}\n${suggestion.before}\n${suggestion.after}`)}`,
        ...state.latest,
        ...suggestion,
        group: '제안',
        as: 'suggestion',
        status: 'waiting',
      }));
      state.suggestions = [...state.suggestions, ...added];
      state.skipped = [...state.skipped.filter((old) => !skipped.some((hit) => hit.hitId === old.hitId)), ...skipped];

      // 먼저 보관하고 나서 화면을 바꾼다. 보관하지 못하면 고치지 않는다
      const baseline = model.baseline ?? model.text;
      const preview = settleOrigins(this.compare(uri, baseline, text).hunks, state.compared, state.origins, state.latest, state.latest).map(({ hunk }) => hunk);
      try {
        const hunks = [...preview, ...state.suggestions];
        await this.channel.call(SaveReview, { uri, review: hunks.length > 0 ? { uri, version: model.version, before: baseline, after: text, hunks, skipped: [...state.skipped] } : null });
      } catch (error) {
        Object.assign(state, { suggestions: before.suggestions, skipped: before.skipped, latest: before.latest });
        throw error;
      }
      if (text !== model.text) {
        model.setBaseline(baseline);
        model.setText(text, { origin: 'agent', by: taskId });
      }
      state.refresh(state.latest);
      const fresh = [...state.compared.map(({ hunk }) => hunk).filter((hunk) => !known.has(hunk.hunkId)), ...added];
      if (keep && fresh.length > 0) await this.settle(state, new Set(fresh.map((hunk) => hunk.hunkId)), 'kept');
      return fresh.map((hunk) => ({ ...hunk, status: keep ? 'kept' : 'waiting' }));
    });
  }

  onWillKeep(participant: (uri: Uri, text: string) => Promise<void>): IDisposable {
    this.keeping.add(participant);
    return toDisposable(() => this.keeping.delete(participant));
  }
  keep(choice: HunkChoice): Promise<number> {
    return this.decide(choice, 'kept');
  }
  revert(choice: HunkChoice): Promise<number> {
    return this.decide(choice, 'reverted');
  }
  private async decide({ uri = null, hunkIds = null, group = null }: HunkChoice, status: 'kept' | 'reverted'): Promise<number> {
    const uris = uri !== null ? [uri] : [...this.counts.get()].flatMap(([key, count]) => (count > 0 ? [key] : []));
    for (const target of uris) {
      await this.withState(target, async (state) => {
        const chosen = (state.view.get()?.hunks ?? []).filter((hunk) => (hunkIds === null || hunkIds.includes(hunk.hunkId)) && (group === null || hunk.group === group));
        if (chosen.length > 0) await this.settle(state, new Set(chosen.map((hunk) => hunk.hunkId)), status);
      });
    }
    return uris.reduce((sum, target) => sum + (this.counts.get().get(target) ?? 0), 0);
  }

  private async settle(state: ReviewState, ids: ReadonlySet<HunkId>, status: 'kept' | 'reverted'): Promise<void> {
    const { model } = state;
    const moment: Moment = { baseline: model.baseline, text: model.text, suggestions: state.suggestions, settled: '', decided: null };
    const chosen = state.compared.filter(({ hunk }) => ids.has(hunk.hunkId));
    const suggested = state.suggestions.filter((hunk) => ids.has(hunk.hunkId));
    const changeIds = (wanted: boolean) => new Set(state.compared.filter(({ hunk }) => ids.has(hunk.hunkId) === wanted).map(({ changeId }) => changeId));
    let baseline = model.baseline;
    let { text } = model;
    if (chosen.length > 0 && state.compose) {
      if (status === 'kept') baseline = state.compose(changeIds(false));
      else {
        const rejected = changeIds(true);
        if (state.blankChangeId !== null && chosen.length === state.compared.length) rejected.add(state.blankChangeId);
        text = state.compose(rejected);
      }
    }
    if (status === 'kept') {
      for (const hunk of suggested) {
        const apply = (whole: string) => {
          const span = hunk.target.anchor && locate(model.uri, whole, hunk.target.anchor);
          const at = span && whole.slice(span.start, span.end) === hunk.before ? span.start : whole.indexOf(hunk.before);
          return at < 0 ? null : whole.slice(0, at) + hunk.after + whole.slice(at + hunk.before.length);
        };
        const next = apply(text);
        if (next === null) throw new AppError('text_changed', '제안한 뒤에 글이 바뀌었습니다');
        text = next;
        if (baseline !== null) baseline = apply(baseline) ?? baseline;
      }
    }
    state.suggestions = state.suggestions.filter((hunk) => !ids.has(hunk.hunkId));
    model.setBaseline(baseline === text ? null : baseline);
    model.setText(text, { origin: 'review' });
    state.refresh();
    try {
      if (status === 'kept') for (const participant of this.keeping) await participant(model.uri, model.baseline ?? model.text);
      // 파일에 다 쓴 뒤에만 보관한 글을 버린다
      await this.texts.save(model.uri);
      await this.keepRecord(state);
    } catch (error) {
      this.goTo(state, moment);
      throw error;
    }
    const decided = { status, hunks: [...chosen.map(({ hunk }) => hunk), ...suggested] };
    state.history.push({ ...moment, settled: model.text, decided });
    this.tell(model.uri, decided, false);
  }

  canRestore(uri: Uri): boolean {
    return (this.states.get(uri)?.state.history.length ?? 0) > 0;
  }
  restore(uri: Uri): Promise<number> {
    return this.withState(uri, async (state) => {
      const moment = state.history.pop();
      if (!moment) return state.count;
      const { model } = state;
      const now = { baseline: model.baseline, text: model.text, suggestions: state.suggestions, settled: '', decided: null };
      // 정한 뒤에 사람이 고친 것은 두고, 정한 것만 무른다
      const undo = (whole: string) => mergePreferring(uri, moment.settled, model.text, whole, 'local');
      this.goTo(state, { ...moment, text: undo(moment.text), baseline: moment.baseline === null ? null : undo(moment.baseline) });
      try {
        await this.keepRecord(state);
        await this.texts.save(uri);
      } catch (error) {
        this.goTo(state, now);
        state.history.push(moment);
        throw error;
      }
      this.changed.fire(uri);
      if (moment.decided) this.tell(uri, moment.decided, true);
      return state.count;
    });
  }
  private goTo(state: ReviewState, { baseline, text, suggestions }: Moment): void {
    state.suggestions = suggestions;
    state.model.setBaseline(baseline === text ? null : baseline);
    state.model.setText(text, { origin: 'review' });
    state.refresh();
  }

  setActive(active: { uri: Uri; hunkId: HunkId } | null): void {
    this.active.set(active);
  }
  /** 둘이 함께 고친 곳이면 두 일에 모두 알린다 */
  private tell(uri: Uri, { status, hunks }: NonNullable<Moment['decided']>, isUndone: boolean): void {
    const byTask = new Map<string, Hunk[]>();
    for (const hunk of hunks) for (const taskId of [hunk.taskId, ...hunk.alsoBy]) byTask.set(taskId, [...(byTask.get(taskId) ?? []), hunk]);
    for (const [taskId, own] of byTask) this.decided.fire({ taskId, uri, status, count: own.length, texts: status === 'reverted' ? own.map(({ after }) => after) : [], isUndone });
  }

  private async keepRecord(state: ReviewState): Promise<void> {
    await this.channel.call(SaveReview, { uri: state.model.uri, review: state.toFile() });
    // 화면은 보관하기 전에 먼저 바뀐다. 보관한 것을 읽는 쪽이 그사이의 옛것을 들고 있지 않게 한 번 더 알린다
    this.changed.fire(state.model.uri);
  }
  private count(uri: Uri, count: number): void {
    if ((this.counts.get().get(uri) ?? 0) === count) return;
    const next = new Map(this.counts.get());
    if (count > 0) next.set(uri, count);
    else next.delete(uri);
    this.counts.set(next);
  }
  private async forget(uri: Uri): Promise<void> {
    await this.channel.call(SaveReview, { uri, review: null });
    this.count(uri, 0);
  }
  private async move(from: Uri, to: Uri): Promise<void> {
    for (const uri of [...this.counts.get().keys()].filter((key) => isInside(key, from))) {
      const { review } = await this.channel.call(LoadReview, { uri });
      if (!review) continue;
      const next = movedPath(uri, from, to);
      const retarget = <T extends { target: Hunk['target'] }>(item: T): T => ({ ...item, target: { ...item.target, uri: next } });
      await this.channel.call(SaveReview, { uri: next, review: { ...review, uri: next, hunks: review.hunks.map(retarget), skipped: review.skipped.map(retarget) } });
      await this.forget(uri);
      const opened = this.states.get(next)?.state;
      if (opened) await this.loadInto(opened);
      else this.count(next, review.hunks.length);
    }
  }
}
registerSingleton(IReviewService, ReviewService, [IWorkbenchChannel, ITextFileService, IFileService, IWorkspaceService, ITelemetryService]);
