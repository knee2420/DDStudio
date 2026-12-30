import type { Anchor, CommentMaterial, Uri } from 'contracts';
import type { NoteEdit, NoteSource, NotesLook } from 'section-notes';
import type { IObservable } from '../../../../base/common/observable';
import type { IDocumentView } from '../../../../editor/common/documentView';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { ContextKey } from '../../../../platform/contextkey/common/contextkey';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import type { SectionNote } from './noteRecords';

export const NOTES_SIDE = 'notes';
/** 고른 글에 이미 메모가 있다 */
export const NoteHereKey = new ContextKey('noteHere', false);
/** 커서 자리의 메모를 연다. 없으면 새 창을 띄우고, 빈 창에서 다시 부르면 바로 이어 쓴다 */
export const FillHere = defineCommand<{ anchor: Anchor } | void>('sectionNotes.fillHere');
/** 고른 글에 이미 있는 메모를 옆 칸에서 편다 */
export const OpenNoteHere = defineCommand('sectionNotes.openHere');
/** 옆 칸의 노트 탭을 편다 */
export const ShowNotes = defineCommand<{ noteId: string; isLarge: boolean } | void>('sectionNotes.show');

export const ISectionNotesService = createServiceIdentifier<ISectionNotesService>('sectionNotesService');
export interface ISectionNotesService {
  readonly all: IObservable<readonly SectionNote[]>;
  /** 이 문서에서 아직 열려 있는 것. 본문의 차례대로 */
  openOf(uri: Uri): readonly SectionNote[];
  /** 커서나 고른 글의 자리에 있는 메모 */
  at(view: IDocumentView): SectionNote | null;

  /** 글 위에 뜬 창의 메모. 아직 저장하지 않은 새 메모일 수도 있다 */
  readonly popup: IObservable<SectionNote | null>;
  /** 커서 자리의 메모를 창으로. 없으면 저장하지 않은 새 메모로 */
  popupAt(view: IDocumentView, anchor?: Anchor): void;
  openPopup(noteId: string): void;
  /** 새 메모에 적은 것이 있으면 저장하고 닫는다 */
  closePopup(): void;
  /** 본문에서 칠할 메모 */
  readonly active: IObservable<string | null>;
  setActive(noteId: string | null): void;

  /** 커서 자리에 저장된 새 메모를 만들고 창도 연다 */
  add(view: IDocumentView): Promise<SectionNote>;
  /** 자리 없이 문서에 남긴다 */
  addText(uri: Uri, text: string): Promise<SectionNote>;
  /** 새 창의 메모면 저장한다 */
  keep(noteId: string): Promise<SectionNote>;
  /** 치는 동안에도 바로 보이고, 멈추면 저장된다 */
  edit(noteId: string, change: NoteEdit<Anchor>): void;
  resolve(noteId: string, isResolved: boolean): Promise<void>;
  remove(noteId: string): Promise<void>;

  /** 옆 칸에서 펴 둔 것. 칸을 오가도 문서마다 남는다 */
  lookOf(uri: Uri): NotesLook;
  readonly looks: IObservable<ReadonlyMap<Uri, NotesLook>>;
  look(uri: Uri, look: Partial<NotesLook>): void;

  /** 이 문서의 서재에 있는 것 */
  libraryOf(uri: Uri): readonly CommentMaterial[];
  sourcesOf(note: SectionNote): readonly NoteSource<Anchor>[];
  /** 체크한 자료와 지침으로 짓는다. Markdown은 회색 제안으로, 아웃라인은 그 불릿의 아래 불릿으로 */
  generate(noteId: string): Promise<void>;
  /** 아웃라인에 쓸 글을 짓는 중인 메모 */
  readonly working: IObservable<string | null>;
  stop(): void;
}
