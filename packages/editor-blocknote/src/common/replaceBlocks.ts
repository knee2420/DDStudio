import { Fragment, Mark, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { typeOf } from './blocks';

/**
 * from~to의 블록들을 next로 바꾼다. 같은 블록은 건드리지 않고 달라진 글자만 고친다.
 * 그래야 다른 곳의 커서와 제안이 살아 있고, 함께 고치는 사람의 글과 부딪히지 않는다.
 */
export function replaceBlocks(tr: Transaction, from: number, to: number, next: readonly ProseMirrorNode[]): void {
  const before: ProseMirrorNode[] = [];
  tr.doc.slice(from, to).content.forEach((node) => before.push(node));
  replaceNodes(tr, from, before, next);
}

function replaceNodes(tr: Transaction, from: number, before: readonly ProseMirrorNode[], next: readonly ProseMirrorNode[]): void {
  const starts = [from];
  before.forEach((node) => starts.push(starts.at(-1)! + node.nodeSize));
  // 뒤에서부터 고치면 앞의 위치가 그대로다
  for (const gap of gaps(before, next, sameNode).flatMap((gap) => pairByType(before, next, gap)).reverse()) {
    const olds = before.slice(gap.before, gap.beforeEnd);
    const news = next.slice(gap.next, gap.nextEnd);
    // 이어진 것은 한 번에 바꾼다. 나눠서 바꾸면 제안 모드에서 넣은 블록의 순서가 뒤집힌다
    let [from, to, nextTo] = [Math.min(olds.length, news.length), olds.length, news.length];
    const flush = () => {
      if (to > from || nextTo > from) tr.replaceWith(starts[gap.before + from], starts[gap.before + to], news.slice(from, nextTo));
    };
    for (let i = from - 1; i >= 0; i -= 1) {
      if (canEdit(olds[i], news[i])) {
        flush();
        editNode(tr, starts[gap.before + i], olds[i], news[i]);
        to = nextTo = i;
      }
      from = i;
    }
    flush();
  }
}

/** 개수가 다르면 같은 종류의 블록끼리 짝짓는다. 제목이 앞에 새로 생겨도 원래 문단은 그 문단으로 남는다 */
function pairByType(before: readonly ProseMirrorNode[], next: readonly ProseMirrorNode[], gap: Gap): Gap[] {
  if (gap.beforeEnd - gap.before === gap.nextEnd - gap.next) return [gap];
  const found = gaps(before.slice(gap.before, gap.beforeEnd), next.slice(gap.next, gap.nextEnd), (one, other) => typeOf(one) === typeOf(other));
  const parts: Gap[] = [];
  let [at, nextAt] = [gap.before, gap.next];
  for (const part of found) {
    const [start, nextStart] = [gap.before + part.before, gap.next + part.next];
    parts.push({ before: at, beforeEnd: start, next: nextAt, nextEnd: nextStart });
    [at, nextAt] = [gap.before + part.beforeEnd, gap.next + part.nextEnd];
    parts.push({ before: start, beforeEnd: at, next: nextStart, nextEnd: nextAt });
  }
  return [...parts, { before: at, beforeEnd: gap.beforeEnd, next: nextAt, nextEnd: gap.nextEnd }];
}

/** 통째로 바꾸지 않고 안을 고칠 수 있는지. 자식을 하나씩 더하고 빼도 되는 블록이거나 자식의 수가 같아야 한다 */
function canEdit(before: ProseMirrorNode, next: ProseMirrorNode): boolean {
  if (typeOf(before) !== typeOf(next) || before.type !== next.type || before.isAtom) return false;
  return before.isTextblock || before.childCount === next.childCount || (before.firstChild !== null && before.type.validContent(Fragment.from(before.firstChild)));
}

function editNode(tr: Transaction, pos: number, before: ProseMirrorNode, next: ProseMirrorNode): void {
  if (before.isTextblock) replaceInline(tr, pos + 1, before.content, next.content);
  else replaceNodes(tr, pos + 1, children(before), children(next));
  for (const [name, value] of Object.entries(next.attrs)) {
    if (name === 'id') continue;
    if (JSON.stringify(before.attrs[name]) !== JSON.stringify(value)) tr.setNodeAttribute(pos, name, value);
  }
}

const children = (node: ProseMirrorNode) => Array.from({ length: node.childCount }, (_, index) => node.child(index));

/** 앞뒤로 같은 글자를 빼고 가운데만 바꾼다 */
export function replaceInline(tr: Transaction, start: number, before: Fragment, next: Fragment): void {
  let from = before.findDiffStart(next);
  const end = before.findDiffEnd(next);
  if (from === null || end === null) return;
  // 두 글자로 이루어진 이모지를 반으로 자르지 않는다
  if (/[\ud800-\udbff]$/.test(before.textBetween(0, from, undefined, ' '))) from -= 1;
  let { a, b } = end;
  if (/^[\udc00-\udfff]/.test(before.textBetween(a, before.size, undefined, ' '))) [a, b] = [a + 1, b + 1];
  // `가가`에서 `가`를 지울 때처럼 앞뒤가 겹치면 뒤쪽을 민다
  const overlap = Math.max(0, from - Math.min(a, b));
  tr.replaceWith(start + from, start + a + overlap, next.cut(from, b + overlap));
}

interface Gap {
  before: number;
  beforeEnd: number;
  next: number;
  nextEnd: number;
}

type Same = (before: ProseMirrorNode, next: ProseMirrorNode) => boolean;

/** 블록의 id는 읽을 때마다 새로 붙으므로 견주지 않는다 */
const sameNode: Same = (before, next) =>
  before.type === next.type &&
  before.text === next.text &&
  before.childCount === next.childCount &&
  JSON.stringify({ ...before.attrs, id: null }) === JSON.stringify({ ...next.attrs, id: null }) &&
  Mark.sameSet(before.marks, next.marks) &&
  children(before).every((child, index) => sameNode(child, next.child(index)));

/** 같은 노드를 가장 많이 남길 때(최장 공통 부분열) 그 사이사이의 달라진 구간 */
function gaps(before: readonly ProseMirrorNode[], next: readonly ProseMirrorNode[], isSame: Same): Gap[] {
  let head = 0;
  while (head < before.length && head < next.length && isSame(before[head], next[head])) head += 1;
  let tail = 0;
  while (tail < before.length - head && tail < next.length - head && isSame(before.at(-1 - tail)!, next.at(-1 - tail)!)) tail += 1;

  const rows = before.length - head - tail;
  const columns = next.length - head - tail;
  const same = (i: number, j: number) => isSame(before[head + i], next[head + j]);
  const lengths = Array.from({ length: rows + 1 }, () => new Uint32Array(columns + 1));
  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = columns - 1; j >= 0; j -= 1) {
      lengths[i][j] = same(i, j) ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }

  const found: Gap[] = [];
  let [i, j] = [0, 0];
  while (i < rows || j < columns) {
    const start = { i, j };
    while ((i < rows || j < columns) && !(i < rows && j < columns && same(i, j))) {
      if (j >= columns || (i < rows && lengths[i + 1][j] >= lengths[i][j + 1])) i += 1;
      else j += 1;
    }
    if (i > start.i || j > start.j) found.push({ before: head + start.i, beforeEnd: head + i, next: head + start.j, nextEnd: head + j });
    while (i < rows && j < columns && same(i, j)) [i, j] = [i + 1, j + 1];
  }
  return found;
}
