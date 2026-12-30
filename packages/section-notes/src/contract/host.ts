import type { NoteEdit, NoteMaterial, SectionNote } from './note';
import type { NoteSource, SourcePlace } from './sources';

/** 앱이 채워 주는 것. 자료를 가져오고, 저장하고, 짓는 일은 모두 앱이 한다 */
export interface NotesHost<A = unknown> {
  /** false면 적어 둔 것을 읽기만 한다 */
  canEdit: boolean;
  /** 지금 글을 짓는 메모 */
  workingId: string | null;

  /** 자료가 오는 곳들. 체크 목록과 「자료 추가」가 이 차례다 */
  sourcePlaces: readonly SourcePlace[];
  /** 이 메모의 체크 목록. 문서가 이미 가진 자료까지 합친 것 */
  sourcesOf(note: SectionNote<A>): readonly NoteSource<A>[];
  find(note: SectionNote<A>, placeId: string, query: string): Promise<readonly NoteMaterial<A>[]>;
  /** 컴퓨터의 파일을 자료로. 비우면 고르는 창을 띄운다 */
  upload(files: readonly File[] | null): Promise<readonly NoteMaterial<A>[]>;
  /** 앱 안에서 끌어 온 것(파일 목록 등). 모르는 것이면 빈 목록 */
  readDrag(get: (type: string) => string): readonly NoteMaterial<A>[];
  /** `[[이름]]`이 가리키는 파일 */
  resolveLink(target: string, from: string): string;
  /** 그림이나 PDF 첫 쪽의 주소. 없으면 null */
  thumbnail(material: NoteMaterial<A>, from: string): Promise<string | null>;
  open(material: NoteMaterial<A>): void;

  edit(noteId: string, change: NoteEdit<A>): void;
  /** 체크한 자료와 지침으로 그 자리의 글을 짓는다 */
  generate(noteId: string): Promise<void>;
  stop(): void;
  resolve(noteId: string, isResolved: boolean): Promise<void>;
  remove(noteId: string): Promise<void>;

  notify(message: string): void;
  fail(error: unknown): void;
}
