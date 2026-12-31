import type { JSONContent } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { Contribution } from './DocumentEditor';
import type { DocumentRange } from './documentTarget';
import { blockText } from './documentTarget';
import { documentMarkdown } from './markdown/markdown';

/** 두 글을 낱말로 견준다. 어떤 엔진으로 할지는 넘기는 쪽이 정한다 */
export type CompareWords = (before: string, after: string) => ReadonlyArray<{ kind: 'same' | 'added' | 'removed'; text: string }>;

/** 화면에 보이는 글에서 달라진 자리 */
export interface ShownDiff {
  /** 이쪽에만 있는 글 */
  words: DocumentRange[];
  /** 달라진 표의 칸. whole이면 칸이 통째로 이쪽에만 있다 */
  cells: Array<DocumentRange & { whole: boolean }>;
  /** 상대쪽에만 있던 글과, 그것이 있었을 자리 */
  gone: Array<{ at: number; text: string }>;
}

interface Shown {
  text: string;
  /** 첫 글자의 자리 */
  from: number;
}
interface Cell extends DocumentRange {
  texts: Shown[];
}
/** 블록 하나와 그 자리 */
export interface PlacedNode {
  node: ProseMirrorNode;
  from: number;
}

const LEAF = /\ufffc/g;
const join = (texts: readonly Shown[]) => texts.map(({ text }) => text).join('\n');

function textsIn({ node, from }: PlacedNode): Shown[] {
  if (node.isTextblock) return [{ text: blockText(node), from: from + 1 }];
  const texts: Shown[] = [];
  node.descendants((child, offset) => {
    if (!child.isTextblock) return true;
    texts.push({ text: blockText(child), from: from + 1 + offset + 1 });
    return false;
  });
  return texts;
}

/** 표 하나뿐이면 그 줄과 칸 */
function gridOf(nodes: readonly PlacedNode[]): Cell[][] | null {
  if (nodes.length !== 1) return null;
  let table: PlacedNode | null = null;
  const [{ node, from }] = nodes as [PlacedNode];
  if (node.type.name === 'table') table = { node, from };
  else if (node.type.name === 'blockContainer' && node.childCount === 1 && node.firstChild!.type.name === 'table') table = { node: node.firstChild!, from: from + 1 };
  if (!table) return null;
  const rows: Cell[][] = [];
  const start = table.from + 1;
  table.node.forEach((row, rowAt) => {
    const cells: Cell[] = [];
    row.forEach((cell, cellAt) => {
      const at = start + rowAt + 1 + cellAt;
      cells.push({ from: at, to: at + cell.nodeSize, texts: textsIn({ node: cell, from: at }) });
    });
    rows.push(cells);
  });
  return rows;
}

/** 앞과 뒤에서부터 같은 것끼리 짝짓고, 남은 가운데는 차례대로 짝짓는다. 짝이 없으면 -1 */
function partners(own: readonly string[], other: readonly string[]): number[] {
  const result = own.map(() => -1);
  let start = 0;
  while (start < own.length && start < other.length && own[start] === other[start]) result[start] = start++;
  let [a, b] = [own.length, other.length];
  while (a > start && b > start && own[a - 1] === other[b - 1]) result[--a] = --b;
  for (let i = start; i < a && i < b; i += 1) result[i] = i;
  return result;
}

function compareTexts(own: readonly Shown[], other: readonly Shown[], otherIs: 'before' | 'after', compare: CompareWords, into: ShownDiff): void {
  const [mine, theirs] = [join(own), join(other)];
  if (mine === theirs) return;
  const starts: number[] = [];
  let length = 0;
  for (const { text } of own) {
    starts.push(length);
    length += text.length + 1;
  }
  const placeAt = (offset: number) => {
    let index = own.length - 1;
    while (index > 0 && starts[index]! > offset) index -= 1;
    const { from, text } = own[index]!;
    return from + Math.min(offset - starts[index]!, text.length);
  };
  let at = 0;
  for (const { kind, text } of otherIs === 'before' ? compare(theirs, mine) : compare(mine, theirs)) {
    const isMine = kind === (otherIs === 'before' ? 'added' : 'removed');
    if (kind !== 'same' && !isMine) {
      const gone = text.replace(LEAF, '');
      if (gone && own.length > 0) into.gone.push({ at: placeAt(at), text: gone });
      continue;
    }
    if (isMine) {
      own.forEach((part, index) => {
        const [from, to] = [Math.max(at, starts[index]!) - starts[index]!, Math.min(at + text.length, starts[index]! + part.text.length) - starts[index]!];
        if (from < to) into.words.push({ from: part.from + from, to: part.from + to });
      });
    }
    at += text.length;
  }
}

/** 이쪽 블록들(own)이 상대쪽(other)과 어디가 다른지. otherIs는 상대가 앞의 글인지 뒤의 글인지다 */
export function diffShown(own: readonly PlacedNode[], other: readonly PlacedNode[], otherIs: 'before' | 'after', compare: CompareWords): ShownDiff {
  const diff: ShownDiff = { words: [], cells: [], gone: [] };
  const [grid, theirs] = [gridOf(own), gridOf(other)];
  if (!grid || !theirs) {
    compareTexts(own.flatMap(textsIn), other.flatMap(textsIn), otherIs, compare, diff);
    return diff;
  }
  const width = (rows: readonly Cell[][]) => Math.max(0, ...rows.map((row) => row.length));
  const column = (rows: readonly Cell[][], at: number) => rows.map((row) => (row[at] ? join(row[at].texts) : '')).join('\n');
  const [mineWide, theirsWide] = [width(grid), width(theirs)];
  const count = (length: number) => Array.from({ length }, (_, at) => at);
  const columns = mineWide === theirsWide ? count(mineWide) : partners(count(mineWide).map((at) => column(grid, at)), count(theirsWide).map((at) => column(theirs, at)));
  const line = (row: readonly Cell[]) => row.map(({ texts }) => join(texts)).join('\t');
  const rows = partners(grid.map((row) => line(columns.flatMap((to, at) => (to >= 0 && row[at] ? [row[at]] : [])))), theirs.map((row) => line(row.filter((_, at) => columns.includes(at)))));
  grid.forEach((row, rowAt) => {
    row.forEach(({ from, to, texts }, columnAt) => {
      const cell = theirs[rows[rowAt]!]?.[columns[columnAt]!];
      if (!cell) diff.cells.push({ from, to, whole: true });
      else if (join(texts) !== join(cell.texts)) {
        diff.cells.push({ from, to, whole: false });
        compareTexts(texts, cell.texts, otherIs, compare, diff);
      }
    });
  });
  return diff;
}

/** 원문의 일부는 들여 쓰여 있을 수 있다. 첫 줄만큼 당겨 그것만으로 읽히게 한다 */
export function withoutIndent(markdown: string): string {
  const indent = /^[ \t]*/.exec(markdown)![0];
  return indent ? markdown.split('\n').map((line) => (line.startsWith(indent) ? line.slice(indent.length) : line.trimStart())).join('\n') : markdown;
}

const isText = ({ type }: JSONContent) => type === 'text' || type === 'hardBreak';
/** 글자를 뺀 뼈대 */
const frameOf = ({ type, attrs: { id: _, ...attrs } = {}, content = [] }: JSONContent): unknown => [type, attrs, content.filter((node) => !isText(node)).map(frameOf)];
const wordsOf = ({ text = '', content = [] }: JSONContent): string => text + content.map(wordsOf).join('\n');

/** 고친 것을 블록 하나 안에서 낱말로 보일 수 있는지. 표의 칸 수, 그림, 서식처럼 글이 아닌 것이 바뀌었으면 앞뒤를 모두 보여야 한다 */
export function fitsInline(before: string, after: string, extensions?: readonly Contribution[]): boolean {
  const [from, to] = [before, after].map((text) => documentMarkdown(extensions).parse(withoutIndent(text))) as [JSONContent, JSONContent];
  return JSON.stringify(frameOf(from)) === JSON.stringify(frameOf(to)) && wordsOf(from) !== wordsOf(to);
}

export type DiffTone = 'added' | 'removed' | 'modified' | 'moved';

/** 원문의 블록 하나 */
export interface DiffRow {
  /** 첫 줄과 마지막 줄. 1부터 센다 */
  lines: readonly [first: number, last: number];
  /** 변경의 이름. 요소의 data-change가 된다 */
  change: string | null;
  tone: DiffTone | null;
  /** 낱말로 견줄 상대편의 원문. gone이면 이쪽에 없는 글도 제자리에 함께 보인다 */
  other?: { text: string; is: 'before' | 'after'; gone?: true };
}
export interface DiffPane {
  markdown: string;
  /** null은 상대편에만 있는 자리 */
  rows: ReadonlyArray<DiffRow | null>;
}
