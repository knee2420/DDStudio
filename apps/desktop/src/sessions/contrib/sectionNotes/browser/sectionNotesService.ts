import type { Anchor, CommentMaterial, Uri } from 'contracts';
import { addRevision, createNote, fitSources, isEmptyNote, nameNote, noteLines, readSources, type NoteEdit, type NoteSource, type NotesLook } from 'section-notes';
import { Debouncer } from '../../../../base/common/async';
import { onUnexpectedError } from '../../../../base/common/event';
import { createId } from '../../../../base/common/ids';
import { Disposable } from '../../../../base/common/lifecycle';
import { combineObservables, ObservableValue, type IObservable } from '../../../../base/common/observable';
import { baseName, withoutExtension } from '../../../../base/common/path';
import { followAnchor, lastingAnchor } from '../../../../editor/common/anchors';
import { readBlocks } from '../../../../editor/common/documentText';
import type { IDocumentView } from '../../../../editor/common/documentView';
import { insertUnder } from '../../../../editor/common/editOperations';
import { isMarkdown, isOutline } from '../../../../editor/common/editorRegistry';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError, isAppError } from '../../../../platform/ipc/common/appError';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { askedIn, IQuickAskService } from '../../../../platform/quickAsk/common/quickAsk';
import { ICitationsService } from '../../../../workbench/contrib/citations/common/citations';
import { ILibraryService, materialOf, readLibrary, textForLibrary } from '../../../../workbench/contrib/library/common/library';
import { IEditorService } from '../../../../workbench/services/editor/common/editorService';
import { IDocumentIndex } from '../../../../workbench/services/files/common/documentIndex';
import { IFileService } from '../../../../workbench/services/files/common/fileService';
import { WorkspaceRecords } from '../../../../workbench/services/records/browser/workspaceRecords';
import { ITextFileService } from '../../../../workbench/services/textfile/common/textfiles';
import { IWorkspaceService } from '../../../../workbench/services/workspace/common/workspace';
import { IJobOutcomes } from '../../../services/jobOutcomes/common/jobOutcomes';
import { IMaterialService } from '../../../services/materials/common/materials';
import { IWritingSessions } from '../../inlineWriting/common/writingSessions';
import { lineOf, noteAt, placeOf, sortNotes } from '../common/notePlaces';
import { BULLETS_INSTRUCTION, bulletsPrompt, noteInstruction, readBulletAnswer } from '../common/notePrompt';
import { NoteRecords, type SectionNote } from '../common/noteRecords';
import { sourcePlaceOf } from '../common/noteSources';
import { ISectionNotesService } from '../common/sectionNotes';

const SAVE_MS = 400;
/** 자료 하나에서, 모두 합쳐 */
const MAX_EACH = 3000;
const MAX_ALL = 40_000;
const CLOSED: NotesLook = { opened: undefined, large: null };

class SectionNotesService extends Disposable implements ISectionNotesService {
  readonly all: IObservable<readonly SectionNote[]>;
  readonly popup: IObservable<SectionNote | null>;
  readonly active = new ObservableValue<string | null>(null);
  readonly looks = new ObservableValue<ReadonlyMap<Uri, NotesLook>>(new Map());
  readonly working = new ObservableValue<string | null>(null);
  private readonly records: WorkspaceRecords<typeof NoteRecords.schema>;
  /** 고쳤지만 아직 저장하지 않은 것 */
  private readonly edited = new ObservableValue<ReadonlyMap<string, SectionNote>>(new Map());
  /** 창을 띄웠지만 아직 남기지 않은 새 메모 */
  private readonly draft = new ObservableValue<SectionNote | null>(null);
  private readonly popupId = new ObservableValue<string | null>(null);
  private readonly saving = this.register(new Debouncer(SAVE_MS));
  private running: AbortController | null = null;

  constructor(
    channel: IContractChannel,
    workspaces: IWorkspaceService,
    files: IFileService,
    private readonly texts: ITextFileService,
    private readonly editors: IEditorService,
    private readonly library: ILibraryService,
    private readonly citations: ICitationsService,
    private readonly index: IDocumentIndex,
    private readonly materials: IMaterialService,
    private readonly sessions: IWritingSessions,
    private readonly ask: IQuickAskService,
    private readonly entitlements: IEntitlementService,
    private readonly notifications: INotificationService,
    private readonly outcomes: IJobOutcomes,
  ) {
    super();
    this.records = this.register(new WorkspaceRecords(channel, workspaces, NoteRecords, ({ noteId }) => noteId));
    this.records.followFiles(files, ({ uri }) => uri, (note, uri) => ({ ...note, uri }));
    this.all = combineObservables([this.records.all, this.edited], (saved, edited) => (edited.size === 0 ? saved : saved.map((note) => edited.get(note.noteId) ?? note)));
    this.popup = combineObservables([this.popupId, this.all, this.draft], (id, all, draft) => (id === null ? null : draft?.noteId === id ? draft : (all.find(({ noteId }) => noteId === id) ?? null)));
    this.register(texts.onDidChange(({ uri, previous, text }) => this.follow(uri, previous, text)));
    this.register(
      workspaces.onDidOpen(() => {
        this.running?.abort();
        this.edited.set(new Map());
        this.draft.set(null);
        this.popupId.set(null);
        this.active.set(null);
        this.looks.set(new Map());
      }),
    );
  }

  private textOf(uri: Uri): string {
    return this.texts.get(uri)?.text ?? '';
  }
  private find(noteId: string): SectionNote {
    const draft = this.draft.get();
    const note = draft?.noteId === noteId ? draft : this.all.get().find((each) => each.noteId === noteId);
    if (!note) throw new AppError('not_found', '이미 지워진 메모입니다');
    return note;
  }
  openOf(uri: Uri): readonly SectionNote[] {
    return sortNotes(uri, this.textOf(uri), this.all.get().filter((note) => note.uri === uri && note.resolvedAt === null));
  }

  /** 고른 글이 있으면 그 글, 없으면 커서가 있는 줄 */
  private here(view: IDocumentView, anchor?: Anchor): { uri: Uri; anchor: Anchor | null; isBelow: boolean; text: string } {
    const { uri } = view;
    if (anchor) return { uri, anchor, isBelow: false, text: isOutline(uri) ? (readBlocks(uri, this.textOf(uri)).find(({ nodeId }) => anchor.kind === 'node' && nodeId === anchor.nodeId)?.text ?? '') : '' };
    const found = view.selection() ?? view.caret() ?? { text: '', anchor: null };
    return { uri, text: found.text, anchor: found.anchor && lastingAnchor(uri, this.textOf(uri), found.anchor), isBelow: 'isBelow' in found && found.isBelow };
  }
  at(view: IDocumentView, anchor?: Anchor): SectionNote | null {
    const own = this.all.get().filter((note) => note.uri === view.uri && note.resolvedAt === null);
    return own.length === 0 ? null : noteAt(this.textOf(view.uri), own, this.here(view, anchor));
  }
  private create({ uri, anchor, isBelow, bullet = null, text = '' }: { uri: Uri; anchor: Anchor | null; isBelow: boolean; bullet?: string | null; text?: string }): SectionNote {
    return createNote({ noteId: createId('note'), uri, anchor, isBelow, bullet, text, line: lineOf(this.textOf(uri), { uri, anchor, isBelow }), now: Date.now() });
  }
  private createAt(view: IDocumentView, anchor?: Anchor): SectionNote {
    const here = this.here(view, anchor);
    return this.create({ uri: here.uri, anchor: here.anchor, isBelow: here.isBelow, bullet: isOutline(here.uri) ? here.text : null });
  }

  popupAt(view: IDocumentView, anchor?: Anchor): void {
    this.closePopup();
    const existing = this.at(view, anchor);
    if (existing) return this.openPopup(existing.noteId);
    const draft = this.createAt(view, anchor);
    this.draft.set(draft);
    this.popupId.set(draft.noteId);
    this.active.set(draft.noteId);
  }
  openPopup(noteId: string): void {
    if (this.popupId.get() !== noteId) this.closePopup();
    this.popupId.set(noteId);
    this.active.set(noteId);
    this.look(this.find(noteId).uri, { opened: noteId });
  }
  closePopup(): void {
    const draft = this.draft.get();
    this.popupId.set(null);
    this.active.set(null);
    if (!draft) return;
    if (isEmptyNote(draft)) this.draft.set(null);
    else this.keep(draft.noteId).catch((error: unknown) => this.notifications.error(error));
  }
  setActive(noteId: string | null): void {
    this.active.set(noteId);
  }

  async add(view: IDocumentView): Promise<SectionNote> {
    const note = this.createAt(view);
    await this.records.save(note);
    this.openPopup(note.noteId);
    return note;
  }
  async addText(uri: Uri, text: string): Promise<SectionNote> {
    const lines = noteLines(text).map((line) => `- ${line}`).join('\n');
    const note = this.create({ uri, anchor: null, isBelow: false, text: lines });
    await this.records.save(note);
    return note;
  }
  async keep(noteId: string): Promise<SectionNote> {
    const note = this.find(noteId);
    if (this.draft.get()?.noteId !== noteId) return note;
    const kept = nameNote(note);
    await this.records.save(kept);
    this.draft.set(null);
    this.look(kept.uri, { opened: noteId });
    return kept;
  }

  /** 저장된 메모를 고친다. 요금제에 막히면 고친 것은 화면에 남고 까닭을 알린다 */
  private put(...notes: readonly SectionNote[]): void {
    const edited = new Map(this.edited.get());
    for (const note of notes) edited.set(note.noteId, note);
    this.edited.set(edited);
    this.saving.schedule(() => this.flush());
  }
  private async flush(): Promise<void> {
    const edited = [...this.edited.get().values()];
    try {
      await this.records.save(...edited);
      this.edited.update((now) => new Map([...now].filter(([id, note]) => !edited.some((saved) => saved.noteId === id && saved === note))));
    } catch (error) {
      this.notifications.error(error, '메모를 저장하지 못했습니다');
    }
  }
  edit(noteId: string, change: NoteEdit<Anchor>): void {
    if (!this.entitlements.has('notes')) return this.entitlements.explain('notes');
    const next = { ...this.find(noteId), ...change, updatedAt: Date.now() };
    if (this.draft.get()?.noteId === noteId) this.draft.set(next);
    else this.put(next);
  }
  async resolve(noteId: string, isResolved: boolean): Promise<void> {
    if (isResolved && this.popupId.get() === noteId) {
      this.popupId.set(null);
      this.active.set(null);
    }
    const now = Date.now();
    this.put({ ...this.find(noteId), resolvedAt: isResolved ? now : null, updatedAt: now });
    await this.saving.flush();
  }
  async remove(noteId: string): Promise<void> {
    this.edited.update((edited) => new Map([...edited].filter(([id]) => id !== noteId)));
    await this.records.remove(noteId);
  }
  /** 글이 바뀌면 메모의 자리도 따라간다 */
  private follow(uri: Uri, previous: string, text: string): void {
    const follow = (note: SectionNote): SectionNote => {
      const anchor = followAnchor(uri, previous, text, note.anchor);
      return anchor === note.anchor ? note : { ...note, anchor };
    };
    const moved = this.all.get().filter((note) => note.uri === uri).flatMap((note) => { const next = follow(note); return next === note ? [] : [next]; });
    if (moved.length > 0) this.put(...moved);
    const draft = this.draft.get();
    if (draft?.uri === uri) this.draft.set(follow(draft));
  }

  lookOf(uri: Uri): NotesLook {
    return this.looks.get().get(uri) ?? CLOSED;
  }
  look(uri: Uri, look: Partial<NotesLook>): void {
    this.looks.set(new Map(this.looks.get()).set(uri, { ...this.lookOf(uri), ...look }));
  }

  libraryOf(uri: Uri): readonly CommentMaterial[] {
    const kept = this.entitlements.has('library') ? this.library.all.get().filter((source) => source.uri === uri) : [];
    return readLibrary(uri, textForLibrary(uri, this.textOf(uri)), kept, { citation: (id) => this.citations.find(id), file: (target) => this.index.resolveNow(target, uri) }).map(({ source }) => materialOf(source));
  }
  sourcesOf(note: SectionNote): readonly NoteSource<Anchor>[] {
    return readSources(note, this.libraryOf(note.uri), sourcePlaceOf);
  }
  private async read(sources: readonly CommentMaterial[]): Promise<{ title: string; text: string }[]> {
    const read = await Promise.all(sources.map((material) => this.materials.read(material, MAX_EACH).then(({ text }) => ({ title: material.title, text: text.slice(0, MAX_EACH) }), () => null)));
    const failed = sources.filter((_, index) => read[index] === null).map(({ title }) => title);
    const { given, left } = fitSources(read.filter((each) => each !== null), MAX_ALL);
    if (failed.length > 0) this.notifications.info(`읽지 못한 자료 ${failed.length}개는 빼고 씁니다`, { detail: failed.join(', ') });
    if (left > 0) this.notifications.info(`자료가 많아 앞의 ${given.length}개만 읽고 씁니다`, { detail: '체크를 줄이면 꼭 볼 것만 읽습니다' });
    return given;
  }

  async generate(noteId: string): Promise<void> {
    if (!this.entitlements.has('notes')) return this.entitlements.explain('notes');
    const note = this.find(noteId);
    const view = this.editors.activeView.get();
    if (!view || view.uri !== note.uri) throw new AppError('invalid', '메모가 있는 문서를 열고 하세요');
    // 아무것도 적지 않은 새 메모는 남기지 않고 바로 이어 쓴다
    const isPlain = this.draft.get()?.noteId === noteId && isEmptyNote(note);
    const kept = isPlain ? note : await this.keep(noteId);
    if (isMarkdown(note.uri)) await this.suggest(view, kept, isPlain);
    else await this.writeBullets(kept);
  }
  private async suggest(view: IDocumentView, note: SectionNote, isPlain: boolean): Promise<void> {
    const session = this.sessions.of(view);
    if (!session) throw new AppError('invalid', '고칠 수 있는 문서에서만 할 수 있습니다');
    const place = placeOf(this.textOf(note.uri), note);
    this.closePopup();
    if (place.anchor) view.caretAfter(place.anchor, place.isBelow);
    else view.focus();
    if (isPlain) return session.suggest();
    this.active.set(note.noteId);
    const checked = this.sourcesOf(note).filter(({ isChecked }) => isChecked).map(({ material }) => material);
    const given = await this.read(checked);
    await session.suggest(noteInstruction(note, given.length > 0), given, `메모 「${note.title}」`);
    const state = session.completion.get();
    if (state.status !== 'shown') return;
    let last = state.text;
    this.addRevision(note.noteId, last, given);
    // 제안을 다듬으면 남긴 기록도 그 글이 된다. 수락하거나 버리면 끝난다
    const subscription = session.completion.onDidChange((next) => {
      if (next.status === 'shown') {
        if (last.endsWith(next.text)) return;
        last = next.text;
        this.addRevision(note.noteId, last, given, true);
      } else if (next.status !== 'asking') subscription.dispose();
    });
  }
  private addRevision(noteId: string, text: string, sources: readonly { title: string }[], isRefined = false): void {
    const note = this.all.get().find((each) => each.noteId === noteId);
    if (!note) return;
    this.put(addRevision(note, { text, sources: sources.map(({ title }) => title), now: Date.now(), isRefined }));
  }

  private async writeBullets(note: SectionNote): Promise<void> {
    const { uri, noteId, anchor } = note;
    this.running?.abort();
    const controller = (this.running = new AbortController());
    this.working.set(noteId);
    const write = async (signal: AbortSignal, jobId: string) => {
      const given = await this.read(this.sourcesOf(note).filter(({ isChecked }) => isChecked).map(({ material }) => material));
      const blocks = new Map(readBlocks(uri, this.textOf(uri)).map((block) => [block.nodeId, block]));
      const path: string[] = [];
      for (let at = anchor?.kind === 'node' ? blocks.get(anchor.nodeId) : undefined; at; at = at.parentId === null ? undefined : blocks.get(at.parentId)) path.unshift(at.text);
      const answer = readBulletAnswer(await this.ask.ask({ feature: 'ai.inline', instruction: BULLETS_INSTRUCTION, prompt: bulletsPrompt(withoutExtension(baseName(uri)), path, noteInstruction(note, given.length > 0), given) }, signal));
      if (answer === '') throw new AppError('invalid', '빈 답이 왔습니다', { retryable: true });
      const reference = await this.texts.acquire(uri);
      try {
        reference.model.setText(insertUnder(reference.model.text, anchor?.kind === 'node' ? anchor.nodeId : null, answer), { origin: 'person' });
      } finally {
        reference.dispose();
      }
      this.addRevision(noteId, answer, given);
      if (this.popupId.get() === noteId) this.closePopup();
      const done = `하위 불릿 ${answer.split('\n').length}개를 넣었습니다`;
      this.notifications.info(done);
      void this.outcomes.setApplied(jobId, uri, true, answer).catch(onUnexpectedError);
      return { summary: done, answer };
    };
    try {
      await this.ask.work({ kind: 'ask.bullets', title: `메모 「${note.title}」`, session: `note/${noteId}`, places: [askedIn(uri, anchor)], ended: (done) => done }, write, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted && !isAppError(error, 'cancelled')) throw error;
    } finally {
      if (this.running === controller) {
        this.running = null;
        this.working.set(null);
      }
    }
  }
  stop(): void {
    this.running?.abort();
  }
}
registerSingleton(ISectionNotesService, SectionNotesService, [IWorkbenchChannel, IWorkspaceService, IFileService, ITextFileService, IEditorService, ILibraryService, ICitationsService, IDocumentIndex, IMaterialService, IWritingSessions, IQuickAskService, IEntitlementService, INotificationService, IJobOutcomes]);
