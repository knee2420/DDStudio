/** 읽힐 자료 하나. 앵커(A)는 앱의 것이라 내용을 모른 채 들고 다닌다 */
export interface NoteMaterial<A = unknown> {
  title: string;
  /** 자료에서 옮긴 글. 자료 전체면 빈 글 */
  quote: string;
  detail: string;
  /** 앱의 파일이면 그 주소 */
  uri: string | null;
  /** 앱이 따로 들고 있는 원본이면 그 번호 */
  sourceId: string | null;
  url: string | null;
  anchor: A | null;
}
/** 이 메모로 지은 글 */
export interface NoteRevision {
  prompt: string;
  text: string;
  /** 읽은 자료의 이름 */
  sources: string[];
  createdAt: number;
}
/** 글의 한 자리에 무엇을 쓸지. 읽힐 자료와 지침을 모아 두고, 그것으로 본문을 짓는다 */
export interface SectionNote<A = unknown> {
  noteId: string;
  uri: string;
  /** 어느 글에. 빈 문서거나 문서 전체의 메모면 null */
  anchor: A | null;
  /** 그 글 바로 아래의 빈 줄 */
  isBelow: boolean;
  title: string;
  /** 지침. `- `로 적은 불릿이고, 자료는 `@[이름](ref:번호)`로 끼어 있다 */
  text: string;
  /** 지침에 끼운 자료 */
  refs: Record<string, NoteMaterial<A>>;
  /** 지침은 건드리지 않고 목록에만 더한 자료 */
  added: NoteMaterial<A>[];
  /** 체크를 끈 자료. 적히지 않은 것은 모두 읽는다 */
  excluded: string[];
  /** 오래된 것이 앞 */
  revisions: NoteRevision[];
  /** 완료한 시각 */
  resolvedAt: number | null;
  createdAt: number;
  updatedAt: number;
}
/** 고칠 수 있는 칸. 나머지는 앱이 정한다 */
export type NoteEdit<A = unknown> = Partial<Pick<SectionNote<A>, 'text' | 'refs' | 'added' | 'excluded'>>;
/** 목록에서 펴 둔 것. 편 적이 없으면(undefined) 첫 메모가 펴져 있다 */
export interface NotesLook {
  opened: string | null | undefined;
  /** 하나만 크게 보기 */
  large: string | null;
}
