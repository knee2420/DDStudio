import type { DiffTools, FileContent, MergeRegion, ReviewBody, ReviewChange, SourceLine } from './types';

export interface FormatInput {
  path: string;
  before: FileContent;
  after: FileContent;
  ignoreWhitespace: boolean;
}

/** 형식이 돌려주는 비교 결과. 수락·거절·반영은 changes와 compose만 보고 한다 */
export interface Comparison<Body extends ReviewBody = ReviewBody> {
  body: Body;
  changes: ReviewChange[];
  /** 거절한 변경을 빼고 다시 만든 내용. 하나도 거절하지 않았거나 모두 거절했을 때는 부르지 않는다 */
  compose(rejected: ReadonlySet<string>): FileContent;
  /** 형식의 화면이 스스로 보여 주는 변경을 화면 순서대로. 여기에 없는 변경은 화면 위에 카드로 나온다 */
  shown?: readonly string[];
  lines?: readonly SourceLine[];
  /** 고친 이유에 적힌 자리(anchor)가 이 변경인지. 없으면 label이 같은지 본다 */
  isAt?(anchor: string, change: ReviewChange): boolean;
}

/** 파일 형식 하나를 견주는 방법. createVersionControl의 formats로 넣는다 */
export interface FormatHandler<Body extends ReviewBody = ReviewBody> {
  /** body의 type과 같다 */
  id: Body['type'];
  accepts(path: string, contents: readonly FileContent[]): boolean;
  /** 다룰 수 없는 모양이면 null. 다음 형식이 맡는다 */
  compare(input: FormatInput, tools: DiffTools): Comparison<Body> | null;
  /** 새 파일이나 지운 파일로 보여 줄 때 한쪽을 비운다. 없으면 다음 형식이 보여 준다 */
  oneSided?(body: Body, added: boolean): Body;
  /** 같은 글(base)에서 갈라진 두 글을 형식에 맞게 합친다. 다룰 수 없으면 null이고, 줄 단위로 합친다 */
  merge?(input: { base: string; local: string; external: string }): FormatMerge | null;
  /** 합친 글이 이 형식으로 읽히는지 */
  isValid?(text: string, path: string): boolean;
  /** 다른 파일로 가는 링크. 끊어졌는지 살핀다 */
  links?(text: string): string[];
}

export interface FormatMerge {
  regions: MergeRegion[];
  kept?: readonly string[];
  /** 고른 결과가 온전한지. 형식의 isValid에 더해 본다 */
  isValid(text: string): boolean;
}

export interface FormatRegistry {
  /** 맡을 수 있는 첫 형식으로 견준다. only를 주면 새 파일이나 지운 파일이다 */
  compare(input: FormatInput, only?: 'added' | 'removed'): Comparison & Pick<FormatHandler, 'links'>;
  /** 처음으로 합칠 수 있다고 한 형식의 결과. 없으면 null */
  merge(path: string, texts: { base: string; local: string; external: string }): FormatMerge | null;
  isValid(path: string, text: string): boolean;
}
