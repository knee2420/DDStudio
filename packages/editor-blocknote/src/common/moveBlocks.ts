import { getNodeById } from '@blocknote/core';
import { closeHistory } from '@tiptap/pm/history';
import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Selection, type Transaction } from '@tiptap/pm/state';
import { isBlockNode } from './blocks';
import type { DocumentEditor } from './DocumentEditor';

/** 블록을 놓는 자리. first와 last는 그 블록에 딸리게, left와 right는 옆에 단을 만들어 */
export interface DropPlace {
  blockId: string;
  side: 'before' | 'after' | 'first' | 'last' | 'left' | 'right';
}

/** 단은 메뉴에서도 다섯까지다 */
const MAX_COLUMNS = 5;

export const nodesOf = (editor: DocumentEditor, ids: readonly string[]): ProseMirrorNode[] => ids.map((id) => getNodeById(id, editor.state.doc)?.node).filter((node) => node !== undefined);
export const hasBlock = (editor: DocumentEditor, id: string): boolean => getNodeById(id, editor.state.doc) !== undefined;

/** 새 블록이 되게 id를 새로 붙인다. 딸린 것도 */
export function withNewIds(node: ProseMirrorNode): ProseMirrorNode {
  if (node.isText || node.isTextblock) return node;
  const children: ProseMirrorNode[] = [];
  node.forEach((child) => void children.push(withNewIds(child)));
  return node.type.create(isBlockNode(node) ? { ...node.attrs, id: crypto.randomUUID() } : node.attrs, children, node.marks);
}

/** 그 자리에 넣는다. 넣을 수 없는 자리면 false이고 아무것도 바꾸지 않는다 */
export function insertNodes(tr: Transaction, { blockId, side }: DropPlace, nodes: readonly ProseMirrorNode[]): boolean {
  const found = getNodeById(blockId, tr.doc);
  if (!found || nodes.length === 0) return false;
  const { node, posBeforeNode: start } = found;
  const end = start + node.nodeSize;
  if (side === 'left' || side === 'right') return insertBeside(tr, start, side, nodes);
  if (side === 'first' || side === 'last') {
    const group = node.type.name === 'blockContainer' ? node.lastChild! : node;
    if (group.type.name !== 'blockGroup' && group !== node) return insertAt(tr, end - 1, [tr.doc.type.schema.nodes['blockGroup']!.create(null, nodes)]);
    const inside = group === node ? 1 : 2;
    return insertAt(tr, side === 'last' ? end - inside : end - group.nodeSize + (group === node ? 1 : 0), nodes);
  }
  return insertAt(tr, side === 'before' ? start : end, nodes);
}

function insertAt(tr: Transaction, at: number, nodes: readonly ProseMirrorNode[]): boolean {
  const $at = tr.doc.resolve(at);
  if (!$at.parent.canReplace($at.index(), $at.index(), Fragment.from(nodes))) return false;
  tr.insert(at, nodes);
  return true;
}

function insertBeside(tr: Transaction, start: number, side: 'left' | 'right', nodes: readonly ProseMirrorNode[]): boolean {
  const { columns, column } = tr.doc.type.schema.nodes;
  if (!columns || !column) return false;
  const $start = tr.doc.resolve(start);
  const added = column.create({ id: crypto.randomUUID() }, nodes);
  if ($start.parent.type === column) {
    const row = $start.node(-1);
    if (row.childCount >= MAX_COLUMNS) return false;
    // 너비를 따로 정해 두었어도, 열이 늘면 다시 똑같이 나눈다
    row.forEach((part, offset) => void (part.attrs['width'] && tr.setNodeAttribute($start.start(-1) + offset, 'width', '')));
    tr.insert(side === 'left' ? $start.before() : $start.after(), added);
    return true;
  }
  const node = $start.nodeAfter!;
  const own = column.create({ id: crypto.randomUUID() }, node);
  if (!$start.parent.canReplaceWith($start.index(), $start.index() + 1, columns)) return false;
  tr.replaceWith(start, start + node.nodeSize, columns.create({ id: crypto.randomUUID() }, side === 'left' ? [added, own] : [own, added]));
  return true;
}

/** 블록을 빼면 비게 되는 열. 빼고 나서 열도 없앤다 */
const emptiedColumns = (editor: DocumentEditor, ids: readonly string[]): string[] => {
  const parents = new Set(ids.map((id) => editor.getParentBlock(id)).filter((parent) => parent?.type === 'column'));
  return [...parents].filter((parent) => parent!.children.every(({ id }) => ids.includes(id))).map((parent) => parent!.id);
};

/** 블록을 뺀다. 그래서 빈 열은 없앤다. between은 뺀 다음 열을 없애기 전에 할 일이다 */
export function takeBlocks(editor: DocumentEditor, ids: readonly string[], between?: (tr: Transaction) => void): void {
  editor.transact((tr) => {
    closeHistory(tr);
    const emptied = emptiedColumns(editor, ids);
    editor.removeBlocks([...ids]);
    between?.(tr);
    const isEmpty = (id: string) => {
      const [only, ...more] = editor.getBlock(id)?.children ?? [];
      return only !== undefined && more.length === 0 && only.type === 'paragraph' && Array.isArray(only.content) && only.content.length === 0;
    };
    const left = emptied.filter(isEmpty);
    if (left.length > 0) editor.removeBlocks(left);
  });
}

/** 그 자리에 놓을 수 있는지 미리 해 본다 */
export const canInsert = (editor: DocumentEditor, place: DropPlace, nodes: readonly ProseMirrorNode[]): boolean => insertNodes(editor.state.tr, place, nodes);

/** 넣고, 넣은 첫 블록에 커서를 둔다 */
export function insertBlockNodes(editor: DocumentEditor, place: DropPlace, nodes: readonly ProseMirrorNode[]): boolean {
  if (!canInsert(editor, place, nodes)) return false;
  editor.transact((tr) => {
    insertNodes(closeHistory(tr), place, nodes);
    placeCursor(tr, nodes[0]!.attrs['id'] as string);
  });
  return true;
}

function placeCursor(tr: Transaction, id: string): void {
  const found = getNodeById(id, tr.doc);
  if (found) tr.setSelection(Selection.near(tr.doc.resolve(found.posBeforeNode + 1)));
}

/** 같은 문서 안에서 옮긴다. copy면 두고 하나 더 만든다. 되돌리기 한 번으로 돌아온다. 놓은 블록들의 id를 준다 */
export function moveBlocks(editor: DocumentEditor, ids: readonly string[], place: DropPlace, { copy = false }: { copy?: boolean } = {}): string[] {
  const nodes = copy ? nodesOf(editor, ids).map(withNewIds) : nodesOf(editor, ids);
  if (!canInsert(editor, place, nodes)) return [];
  if (copy) insertBlockNodes(editor, place, nodes);
  else
    takeBlocks(editor, ids, (tr) => {
      insertNodes(tr, place, nodes);
      placeCursor(tr, ids[0]!);
    });
  return nodes.map((node) => node.attrs['id'] as string);
}

/** 거기 놓아도 그대로인 자리인지 */
export function isSamePlace(editor: DocumentEditor, ids: readonly string[], { blockId, side }: DropPlace): boolean {
  const isTogether = ids.every((id, index) => index === 0 || editor.getNextBlock(ids[index - 1]!)?.id === id);
  if (!isTogether) return false;
  if (side === 'before') return editor.getPrevBlock(blockId)?.id === ids.at(-1);
  if (side === 'after') return editor.getNextBlock(blockId)?.id === ids[0];
  if (side === 'first') return editor.getBlock(blockId)?.children[0]?.id === ids[0];
  return side === 'last' && editor.getBlock(blockId)?.children.at(-1)?.id === ids.at(-1);
}
