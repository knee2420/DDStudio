import type { Anchor, Uri } from 'contracts';
import type { Event } from '../../base/common/event';
import type { IObservable } from '../../base/common/observable';
import type { IDocumentWriting } from './documentWriting';

/** 고른 글 */
export interface DocumentSelection {
  text: string;
  /** 고른 글이 걸친 블록들. 첫 블록의 자리 */
  anchor: Anchor;
}

/** 커서가 있는 자리 */
export interface DocumentCaret extends Omit<DocumentSelection, 'anchor'> {
  /** 문서가 비어 있으면 null */
  anchor: Anchor | null;
  /** 커서가 빈 줄에 있다. 붙들 글이 없으므로 anchor는 바로 앞의 글이다 */
  isBelow: boolean;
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
  /** 커서가 있거나 마지막으로 있던 줄. 커서를 둔 적이 없으면 맨 끝 줄, 아직 그려지지 않았으면 null */
  caret(): DocumentCaret | null;
  /** 이 자리 뒤에 커서를 둔다. isBelow면 바로 아래의 빈 줄에, 없으면 하나 만들어서. 못 찾거나 고칠 수 없으면 false */
  caretAfter(anchor: Anchor, isBelow?: boolean): boolean;
  /** 쓰는 자리에 글을 넣는 길. 고칠 수 없는 문서나 아직 준비되지 않았으면 null */
  readonly writing: IObservable<IDocumentWriting | null>;
  focus(): void;
  /** 편집기의 찾기 칸을 연다. 없으면 false */
  find(): boolean;
}
