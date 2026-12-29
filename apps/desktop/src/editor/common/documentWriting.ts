import type { Event } from '../../base/common/event';

/** 커서 앞뒤의 글 */
export interface WritingPlace {
  before: string;
  after: string;
  /** 커서가 있는 문단의 앞부분과 뒷부분 */
  blockBefore: string;
  blockAfter: string;
  heading: string | null;
}
/** 편집기 안의 자리. 글이 바뀌면 맞지 않으므로 오래 들고 있지 않는다 */
export interface WritingRange {
  from: number;
  to: number;
}
export interface ScreenPoint {
  x: number;
  y: number;
}
export interface ScreenBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** 사람이 쓰고 있는 자리에 글을 넣는 길. 넣은 것은 모두 편집기의 되돌리기 한 번으로 빠진다 */
export interface IDocumentWriting {
  /** 글이나 커서가 바뀌었을 때 */
  readonly onDidMove: Event<void>;
  /** 글을 고르고 있거나 조합 중이면 null */
  place(): WritingPlace | null;

  /** 커서 뒤에 회색으로 보이는 글. 문서에는 없다 */
  suggestion(): string | null;
  suggest(text: string | null): void;
  accept(part: 'all' | 'word'): void;

  /** 고른 자리. 블록 여럿에 걸치면 그 블록들을 통째로 */
  selected(): WritingRange | null;
  read(range: WritingRange): string;
  /** 그 자리 앞뒤의 글 */
  around(range: WritingRange): { before: string; after: string };
  /** 바꾸고, 새 글이 놓인 자리를 준다. 못 바꾸면 null */
  replace(range: WritingRange, markdown: string): WritingRange | null;
  /** 커서 자리에 넣는다. 커서를 둔 적이 없으면 문서 끝에 */
  insert(markdown: string): WritingRange | null;
  /** 끌어 온 것이 화면의 그 점에서 놓일 자리를 선으로 보인다. isInline이면 글자 사이에, 아니면 블록 사이에 */
  showDrop(point: ScreenPoint, isInline: boolean): void;
  /** 보인 그 자리에 넣는다 */
  dropAt(point: ScreenPoint, markdown: string, isInline: boolean): void;
  /** 그려진 글의 한 점에 커서를 둔다. container는 DOM의 마디다 */
  caretAt(container: object, offset: number): void;
  /** 그 점이 든 블록 바로 아래의 빈 줄에 커서를 둔다. 빈 줄이 없으면 만든다 */
  caretBelow(container: object): void;
  undo(): void;
  /** 커서가 그려진 곳 */
  caretBox(): ScreenBox | null;
  rangeBox(range: WritingRange): ScreenBox | null;
}
