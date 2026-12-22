import { Extension, type CommandProps } from '@tiptap/core';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import { NodeSelection, Selection } from '@tiptap/pm/state';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    blockEditing: {
      /** 고른 블록을 한 칸 위로 */
      moveBlockUp: () => ReturnType;
      /** 고른 블록을 한 칸 아래로 */
      moveBlockDown: () => ReturnType;
      /** 고른 블록을 바로 아래에 하나 더 */
      duplicateBlock: () => ReturnType;
      /** 고른 블록을 지운다 */
      deleteBlock: () => ReturnType;
    };
  }
}

/** 고른 범위를 덮는 블록들. 목록 안이면 항목, 표 안이면 표 전체다 */
export function selectedBlocks(state: Pick<EditorState, 'selection'>) {
  const { selection } = state;
  const range = selection.$from.blockRange(selection.$to, (node) => !['tableRow', 'tableHeader', 'tableCell', 'table'].includes(node.type.name) && !node.isTextblock);
  if (selection instanceof NodeSelection && selection.node.isBlock) {
    const { $from } = selection;
    return { from: selection.from, to: selection.to, parent: $from.parent, index: $from.index(), endIndex: $from.index() + 1 };
  }
  if (!range) return null;
  // 항목 안의 첫 문단이면 항목을 고른 것으로 본다
  const item = range.$from.node(range.depth);
  if (/^(listItem|taskItem)$/.test(item.type.name) && range.startIndex === 0) {
    const index = range.$from.index(range.depth - 1);
    return { from: range.$from.before(range.depth), to: range.$from.after(range.depth), parent: range.$from.node(range.depth - 1), index, endIndex: index + 1 };
  }
  return { from: range.start, to: range.end, parent: range.parent, index: range.startIndex, endIndex: range.endIndex };
}

function move({ tr, dispatch }: CommandProps, direction: -1 | 1): boolean {
  const blocks = selectedBlocks(tr);
  if (!blocks) return false;
  const { from, to, parent, index, endIndex } = blocks;
  const neighbor = parent.maybeChild(direction < 0 ? index - 1 : endIndex);
  if (!neighbor) return false;
  if (!dispatch) return true;
  const offset = direction * neighbor.nodeSize;
  const { selection } = tr;
  // 옆 블록을 반대쪽으로 옮긴다. 고른 블록은 그대로여서 안의 커서도 지켜진다
  if (direction < 0) tr.delete(from - neighbor.nodeSize, from).insert(to - neighbor.nodeSize, neighbor);
  else tr.delete(to, to + neighbor.nodeSize).insert(from, neighbor);
  shiftSelection(tr, selection, offset);
  tr.scrollIntoView();
  return true;
}

/** 고른 것을 종류 그대로(글자, 블록 하나, 블록 여럿) 옮긴 자리에 다시 고른다 */
function shiftSelection(tr: Transaction, selection: Selection, offset: number): void {
  const { anchor, head } = selection;
  tr.setSelection(Selection.fromJSON(tr.doc, { ...selection.toJSON(), anchor: anchor + offset, head: head + offset }));
}

/** 블록 이동, 복제, 삭제 */
export const BlockCommands = Extension.create({
  name: 'blockCommands',
  addCommands: () => ({
    moveBlockUp: () => (props) => move(props, -1),
    moveBlockDown: () => (props) => move(props, 1),
    duplicateBlock: () => ({ tr, dispatch }) => {
      const blocks = selectedBlocks(tr);
      if (!blocks) return false;
      if (!dispatch) return true;
      const size = blocks.to - blocks.from;
      const { selection } = tr;
      tr.insert(blocks.to, tr.doc.slice(blocks.from, blocks.to).content);
      shiftSelection(tr, selection, size);
      tr.scrollIntoView();
      return true;
    },
    deleteBlock: () => ({ tr, dispatch }) => {
      const blocks = selectedBlocks(tr);
      if (!blocks) return false;
      if (dispatch) tr.deleteRange(blocks.from, blocks.to).scrollIntoView();
      return true;
    },
  }),
  addKeyboardShortcuts() {
    return {
      'Mod-Shift-ArrowUp': () => this.editor.commands.moveBlockUp(),
      'Mod-Shift-ArrowDown': () => this.editor.commands.moveBlockDown(),
      'Mod-d': () => this.editor.commands.duplicateBlock(),
    };
  },
});
