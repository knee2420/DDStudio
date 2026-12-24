import type { Anchor, Uri } from 'contracts';
import type { Event } from '../../base/common/event';

/** 고른 글 */
export interface DocumentSelection {
  text: string;
  /** 고른 글이 걸친 블록들. 첫 블록의 자리 */
  anchor: Anchor;
}

/** 그려진 문서 하나. 어느 편집기든 같다 */
export interface IDocumentView {
  readonly uri: Uri;
  /** 문서가 든 상자. 화면에서만 있다 */
  readonly element: unknown;
  /** 다시 그려져서 자리가 달라졌을 수 있을 때 */
  readonly onDidLayout: Event<void>;
  /** 그 자리로 간다. 못 찾으면 false */
  reveal(anchor: Anchor): boolean;
  /** 고른 글. 없으면 null */
  selection(): DocumentSelection | null;
  focus(): void;
  /** 편집기의 찾기 칸을 연다. 없으면 false */
  find(): boolean;
}
