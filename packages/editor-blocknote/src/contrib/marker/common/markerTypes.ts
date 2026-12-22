import type { DocumentRange, DocumentTarget } from '../../../common/documentTarget';

/** Marker의 종류. 더할 때는 여기에 한 줄, 이름은 locales의 `marker.<종류>`, 색은 tokens.css의 `--dd-marker-<종류>` */
export const MARKER_KINDS = ['note', 'evidence', 'search', 'change', 'warning', 'highlight'] as const;
export type MarkerKind = (typeof MARKER_KINDS)[number];

/** 본문 밖의 화면. 속성은 properties, 옆 목차는 outline */
export interface ViewTarget {
  view: string;
}

/** 사람과 에이전트가 적는 내용 */
export interface MarkerText {
  kind: MarkerKind;
  title: string;
  text: string;
}

/** 저장하는 내용. 자리는 따로 둔다 */
export interface MarkerContent extends MarkerText {
  /** 참여자 모두에게 같은 번호. 달 때 정해지고 바뀌지 않는다 */
  number: number;
  /** 단 참여자. 혼자 쓰는 편집기면 null */
  author: string | null;
  /** 본문 밖의 화면에 달았으면 그 이름 */
  view?: string;
}

/** 대상 하나를 가리키는 표시. 파일에는 남지 않는다 */
export interface Marker extends MarkerContent {
  id: string;
  /** 대상의 지금 자리. 글자 일부, 블록, 이미지나 멘션 하나다. 이어진 블록 여럿에 달았으면 블록마다 하나, 본문 밖의 화면이면 비어 있다 */
  ranges: DocumentRange[];
}

export interface NewMarker extends Partial<MarkerText> {
  /** 무엇에 다는지. 글로 가리키면 한 곳만 맞아야 한다 */
  at: DocumentTarget | DocumentRange | ViewTarget;
  id?: string;
}

/** 편집기가 들고 있는 것. 내용과 자리를 나눠 둔다 */
export interface MarkerEntry {
  id: string;
  content: MarkerContent;
  ranges: DocumentRange[];
}
