import type { NoteMaterial } from './note';

/** 자료가 오는 곳 하나. 무엇이 있고 뭐라 부르는지는 앱이 정한다 */
export interface SourcePlace {
  id: string;
  /** 체크 목록에서 묶음의 이름 */
  title: string;
  /** 묶음이 처음에 펴져 있는지 */
  isOpen: boolean;
  /** 사람이 찾아서 고를 수 있는 곳이면 */
  pick?: SourcePick;
}
export interface SourcePick {
  /** 지침에서 부르는 글자 하나 */
  key: string;
  icon: 'library' | 'folder';
  /** 빈 지침에 적어 두는 안내 */
  hint: string;
  /** 「자료 추가」에 적는 말 */
  menu: string;
  /** 찾는 칸의 이름 */
  search: string;
  /** 지침에서 부른 목록의 이름과, 맞는 것이 없을 때의 말 */
  list: string;
  nothing: string;
  /** 있으면, 고를 것이 하나도 없을 때 찾는 칸 대신 알린다 */
  empty?: string;
}
export type SourceKind = 'image' | 'video' | 'pdf' | 'web' | 'outline' | 'document';
/** 메모의 체크 목록 한 줄 */
export interface NoteSource<A = unknown> {
  key: string;
  material: NoteMaterial<A>;
  /** 어디서 온 것인지. `SourcePlace`의 id */
  placeId: string;
  kind: SourceKind;
  isChecked: boolean;
}
