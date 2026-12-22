import { Extension, type CommandProps } from '@tiptap/core';
import { Selection, TextSelection } from '@tiptap/pm/state';
import { blockAt, listOf, siblingBlocks } from '../../../common/blocks';
import { BlockSelection, selectedBlocks } from '../../../common/blockSelection';
import { deleteBlocks, mapBlock, placeBlock } from '../../../common/editBlocks';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    blockEditing: {
      /** 고른 블록을 한 칸 위로 */
      moveBlockUp: () => ReturnType;
      /** 고른 블록을 한 칸 아래로 */
      moveBlockDown: () => ReturnType;
      /** 고른 블록을 바로 아래에 하나 더 */
      duplicateBlock: () => ReturnType;
      /** 아래에 빈 블록을 넣고 커서를 둔다. 목록 항목이면 같은 종류의 항목이다. at은 블록 안의 자리이고, 안 적으면 커서가 있는 블록이다 */
      insertBlockBelow: (at?: number) => ReturnType;
      /** 고른 블록을 지운다 */
      deleteBlock: () => ReturnType;
    };
  }
}

/** 옆 블록을 반대쪽으로 옮긴다. 고른 블록은 그대로여서 안의 커서도 지켜진다 */
function move({ tr, dispatch }: CommandProps, direction: -1 | 1): boolean {
  const blocks = selectedBlocks(tr.selection);
  if (blocks.length === 0) return false;
  const siblings = siblingBlocks(tr.doc, blocks[0]);
  const first = siblings.findIndex(({ from }) => from === blocks[0].from);
  const neighbor = siblings[direction < 0 ? first - 1 : first + blocks.length];
  // 하위 항목과 그 바깥 블록을 함께 고르면 나란하지 않아서 옮기지 않는다
  if (!neighbor || blocks.some(({ from }, index) => siblings[first + index]?.from !== from)) return false;
  if (!dispatch) return true;
  const steps = tr.steps.length;
  placeBlock(tr, direction < 0 ? blocks.at(-1)!.to : blocks[0].from, neighbor.node, listOf(tr.doc, neighbor));
  deleteBlocks(tr, [mapBlock(neighbor, tr, steps)]);
  tr.scrollIntoView();
  return true;
}

function duplicate({ tr, dispatch }: CommandProps): boolean {
  const { doc, selection } = tr;
  const blocks = selectedBlocks(selection);
  if (blocks.length === 0) return false;
  if (!dispatch) return true;
  let end = blocks.at(-1)!.to;
  const starts = blocks.map((block) => {
    const start = placeBlock(tr, end, block.node, listOf(doc, block));
    end = start + block.node.nodeSize;
    return start;
  });
  // 하나면 커서나 고른 글자를 새 블록의 같은 자리로, 여럿이면 새 블록들을 고른다
  const offset = starts[0] - blocks[0].from;
  const { anchor, head } = selection;
  tr.setSelection(
    blocks.length === 1
      ? Selection.fromJSON(tr.doc, { ...selection.toJSON(), anchor: anchor + offset, head: head + offset })
      : BlockSelection.create(tr.doc, starts[0], end),
  );
  tr.scrollIntoView();
  return true;
}

function insertBelow({ tr, dispatch }: CommandProps, at?: number): boolean {
  const block = at === undefined ? selectedBlocks(tr.selection).at(-1) : blockAt(tr.doc.resolve(at));
  if (!block) return false;
  if (!dispatch) return true;
  const list = listOf(tr.doc, block);
  const paragraph = tr.doc.type.schema.nodes.paragraph.create();
  const start = placeBlock(tr, block.to, list ? block.node.type.create(null, paragraph) : paragraph, list);
  tr.setSelection(TextSelection.create(tr.doc, start + (list ? 2 : 1))).scrollIntoView();
  return true;
}

/** 블록 이동, 복제, 추가, 삭제 */
export const BlockCommands = Extension.create({
  name: 'blockCommands',
  addCommands: () => ({
    moveBlockUp: () => (props) => move(props, -1),
    moveBlockDown: () => (props) => move(props, 1),
    duplicateBlock: () => duplicate,
    insertBlockBelow: (at) => (props) => insertBelow(props, at),
    deleteBlock: () => ({ tr, dispatch }) => {
      const blocks = selectedBlocks(tr.selection);
      if (blocks.length === 0) return false;
      if (dispatch) {
        deleteBlocks(tr, blocks);
        tr.scrollIntoView();
      }
      return true;
    },
  }),
  addKeyboardShortcuts() {
    return {
      // 더 옮길 곳이 없어도 받는다. 넘기면 브라우저가 글자를 고른다
      'Mod-Shift-ArrowUp': () => this.editor.commands.moveBlockUp() || true,
      'Mod-Shift-ArrowDown': () => this.editor.commands.moveBlockDown() || true,
      'Mod-d': () => this.editor.commands.duplicateBlock(),
    };
  },
});
