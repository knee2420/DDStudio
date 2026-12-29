export interface Heading {
  id: string;
  /** 1부터 6 */
  level: number;
  title: string;
  /** `#`이 시작하는 곳 */
  start: number;
  /** 제 본문이 시작하는 곳 */
  bodyStart: number;
  /** 제 본문이 끝나는 곳. 다음 제목 앞 */
  bodyEnd: number;
  /** 아래 제목까지 모두 끝나는 곳 */
  end: number;
  /** 바로 위 제목 */
  parentId: string | null;
}
export interface HeadingMove {
  /** 어느 제목의. null이면 문서의 맨 끝 */
  to: string | null;
  /** 앞에, 뒤에(아래 제목까지 지나서), 아래 제목으로 */
  where: 'before' | 'after' | 'inside';
}
export interface HeadingEdit {
  markdown: string;
  /** 고친 뒤 그 제목의 번호 */
  id: string | null;
}
/** 아웃라인의 불릿. 앱이 편집기의 모양과 맞바꾼다 */
export interface ScaffoldNode {
  text: string;
  note: string;
  children: ScaffoldNode[];
}
/** 같은 글을 함께 쓰는 자리 하나의 지금 글 */
export interface MirrorPlace {
  id: string;
  text: string;
}
export type MirrorResult = { kind: 'same' } | { kind: 'spread'; text: string; to: string[] } | { kind: 'conflict'; texts: { text: string; ids: string[] }[] };
