import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { Selection, Transaction } from '@tiptap/pm/state';
import { blockAt } from '../../../common/blocks';
import type { DocumentRange } from '../../../common/documentTarget';

/** 자리가 노드 하나(블록, 이미지, 멘션)와 꼭 맞으면 그 노드, 글자의 일부면 null */
export function nodeIn(doc: ProseMirrorNode, { from, to }: DocumentRange): ProseMirrorNode | null {
  const node = doc.nodeAt(from);
  return node && !node.isText && from + node.nodeSize === to ? node : null;
}

/** 범위를 대상 하나하나로 나눈다. 블록에서 시작하면 블록마다, 글자에서 시작하면 문단마다 하나다 */
export function targetsIn(doc: ProseMirrorNode, { from, to }: DocumentRange): DocumentRange[] {
  const targets: DocumentRange[] = [];
  if (!doc.resolve(from).parent.inlineContent) {
    for (let at = from, node = doc.nodeAt(at); node && at < to; at += node.nodeSize, node = doc.nodeAt(at)) targets.push({ from: at, to: at + node.nodeSize });
    return targets;
  }
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return;
    const part = { from: Math.max(from, pos + 1), to: Math.min(to, pos + node.nodeSize - 1) };
    if (part.from < part.to) targets.push(part);
  });
  return targets;
}

/** 고른 것. 고른 글자가 없으면 커서가 있는 블록이다 */
export function selectedRange({ $from, from, to, empty }: Selection): DocumentRange {
  const block = empty ? blockAt($from) : null;
  return block ? { from: block.from, to: block.to } : { from, to };
}

/**
 * 고친 뒤의 대상 자리. 앞뒤에 쓴 글은 대상에 넣지 않고, 대상을 다른 내용으로 바꾸면 새 내용에 남는다.
 * 대상이 지워졌으면 null. start는 이 자리가 몇 번째 단계 뒤의 것인지다
 */
export function followTarget(range: DocumentRange, tr: Transaction, start = 0): DocumentRange | null {
  const before = tr.docs[start] ?? tr.doc;
  const mapping = tr.mapping.slice(start);
  const first = mapping.mapResult(range.from, 1);
  const last = mapping.mapResult(range.to, -1);
  const from = first.deletedAfter && !first.deletedBefore ? mapping.map(range.from, -1) : first.pos;
  const to = last.deletedBefore && !last.deletedAfter ? mapping.map(range.to, 1) : last.pos;
  const node = nodeIn(before, range);
  const next = from < to ? targetsIn(tr.doc, { from, to })[0] : undefined;
  if (next && Boolean(node) === Boolean(nodeIn(tr.doc, next)) && node?.isBlock === nodeIn(tr.doc, next)?.isBlock) return next;
  return findMoved(range, before, tr.doc);
}

/** 옮긴 블록은 지웠다가 넣은 것이다. 대상이나 그것을 담은 블록이 다른 곳에 그대로 있는지 찾는다 */
function findMoved({ from, to }: DocumentRange, before: ProseMirrorNode, after: ProseMirrorNode): DocumentRange | null {
  const $from = before.resolve(from);
  const holders = Array.from({ length: $from.depth }, (_, index) => ({ node: $from.node($from.depth - index), pos: $from.before($from.depth - index) }));
  const own = nodeIn(before, { from, to });
  for (const { node, pos } of own ? [{ node: own, pos: from }, ...holders] : holders) {
    const found = positionsOf(after, node);
    if (found.length === 1 && positionsOf(before, node).length === 1) return { from: from - pos + found[0], to: to - pos + found[0] };
  }
  return null;
}

/** BlockNote는 옮긴 블록을 새로 만든다. 그래도 id와 내용은 같다 */
function positionsOf(doc: ProseMirrorNode, target: ProseMirrorNode): number[] {
  const found: number[] = [];
  doc.descendants((node, pos) => {
    if (node === target || (node.type.name === 'blockContainer' && node.eq(target))) found.push(pos);
  });
  return found;
}
