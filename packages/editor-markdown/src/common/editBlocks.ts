import { Fragment, NodeRange, Slice, type Node as ProseMirrorNode, type NodeType } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { findWrapping, ReplaceAroundStep } from '@tiptap/pm/transform';
import { isList, type Block } from './blocks';

/**
 * 블록을 at에 넣고 넣은 자리를 돌려준다. list는 항목일 때 담고 있던 목록이다.
 * 항목은 옆에 같은 종류의 목록이 있으면 거기에 잇고, 목록 사이에 다른 것을 넣으면 목록을 나눈다.
 */
export function placeBlock(tr: Transaction, at: number, node: ProseMirrorNode, list: ProseMirrorNode | null): number {
  const $at = tr.doc.resolve(at);
  if (list?.type === $at.parent.type) {
    tr.insert(at, node);
    return at;
  }
  if (isList($at.parent)) {
    if ($at.index() === 0) return placeBlock(tr, $at.before(), node, list);
    if ($at.index() === $at.parent.childCount) return placeBlock(tr, $at.after(), node, list);
    tr.split(at);
    return placeBlock(tr, at + 1, node, list);
  }
  if (list && $at.nodeBefore?.type === list.type) return placeBlock(tr, at - 1, node, list);
  if (list && $at.nodeAfter?.type === list.type) return placeBlock(tr, at + 1, node, list);
  tr.insert(at, list ? list.copy(Fragment.from(node)) : node);
  return list ? at + 1 : at;
}

/** 블록들을 지운다. 비게 된 목록도 지우고, 맞닿게 된 같은 종류의 목록은 잇는다 */
export function deleteBlocks(tr: Transaction, blocks: readonly Block[]): void {
  // 뒤에서부터 지우면 앞의 위치가 그대로다
  for (const { from, to } of [...blocks].reverse()) {
    const steps = tr.steps.length;
    tr.deleteRange(from, to);
    joinLists(tr, tr.mapping.slice(steps).map(from));
  }
}

/** 앞에서 한 편집만큼 자리를 옮긴다 */
export const mapBlock = ({ node, from, to }: Block, tr: Transaction, steps: number): Block => {
  const mapping = tr.mapping.slice(steps);
  return { node, from: mapping.map(from), to: mapping.map(to, -1) };
};

/** 같은 종류의 목록이 at에서 맞닿으면 잇는다 */
function joinLists(tr: Transaction, at: number): void {
  const { nodeBefore, nodeAfter } = tr.doc.resolve(at);
  if (nodeBefore && isList(nodeBefore) && nodeBefore.type === nodeAfter?.type) tr.join(at);
}

/** 목록 항목을 목록에서 꺼내 그 자리에 일반 글로 둔다. 하위 항목은 목록으로 남는다. from은 항목 바로 앞이다 */
export function unwrapItem(tr: Transaction, from: number): void {
  const $start = tr.doc.resolve(from + 1);
  const $end = tr.doc.resolve($start.end());
  const steps = tr.steps.length;
  tr.lift(new NodeRange($start, $end, $start.depth), $start.depth - 2);
  joinLists(tr, tr.mapping.slice(steps).map($end.pos));
}

/** 목록 항목 하나를 다른 종류의 목록으로 바꾼다. 목록의 가운데면 목록을 나눈다. from은 항목 바로 앞이다 */
export function itemToList(tr: Transaction, from: number, list: NodeType): void {
  const { parent, nodeAfter: item } = tr.doc.resolve(from);
  const index = tr.doc.resolve(from).index();
  if (index < parent.childCount - 1) tr.split(from + item!.nodeSize);
  if (index > 0) tr.split(from);
  const start = index > 0 ? from + 1 : from - 1;
  const end = start + item!.nodeSize + 2;
  // 안의 글은 그대로 두고 겉의 목록과 항목만 바꾼다
  const wrapper = list.create(null, list.contentMatch.defaultType!.create());
  tr.step(new ReplaceAroundStep(start, end, start + 2, end - 2, new Slice(Fragment.from(wrapper), 0, 0), 2, true));
  joinLists(tr, end);
  joinLists(tr, start);
}

/** 문단이나 제목을 목록으로 감싼다. 목록이 들어갈 수 없는 곳이면 그대로 둔다. from은 블록 바로 앞이다 */
export function textToList(tr: Transaction, from: number, list: NodeType): void {
  tr.setBlockType(from + 1, from + 1, list.schema.nodes.paragraph);
  const range = tr.doc.resolve(from + 1).blockRange()!;
  const wrapping = findWrapping(range, list);
  if (!wrapping) return;
  tr.wrap(range, wrapping);
  joinLists(tr, range.end + 4);
  joinLists(tr, range.start);
}
