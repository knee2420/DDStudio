import type { Editor, JSONContent, Range } from '@tiptap/core';
import { NodeSelection, type Transaction } from '@tiptap/pm/state';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

/** 고른 자리를 글자가 없는 노드로 바꾸고 그 노드를 고른다. 화면은 비어 있는 노드가 골라지면 적는 칸을 연다 */
export function replaceWithAtom(tr: Transaction, node: ProseMirrorNode, { from, to }: Range = tr.selection): void {
  tr.replaceRangeWith(from, to, node);
  let at = -1;
  tr.doc.descendants((found, pos) => {
    if (found === node) at = pos;
    return at < 0;
  });
  if (at >= 0) tr.setSelection(NodeSelection.create(tr.doc, at)).scrollIntoView();
}

/** 메뉴에서 넣을 때 */
export const insertAtom = (editor: Editor, content: JSONContent): boolean =>
  editor.commands.command(({ tr, dispatch }) => {
    if (dispatch) replaceWithAtom(tr, editor.schema.nodeFromJSON(content));
    return true;
  });
