import { Extension, type Editor } from '@tiptap/core';
import { AllSelection, Plugin, Selection, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { allBlocks, childBlocks, isFrame, type Block } from '../../../common/blocks';
import { BlockSelection, isWholeBlock, selectedBlocks } from '../../../common/blockSelection';
import './blockSelecting.css';

const isBlockSelection = ({ state }: Editor) => state.selection instanceof BlockSelection;

function select({ state, view }: Editor, from: number, to: number, backward = false): true {
  view.dispatch(state.tr.setSelection(BlockSelection.create(state.doc, from, to, backward)).scrollIntoView());
  return true;
}

/** 커서가 있는 블록을 고른다 */
function selectCurrent(editor: Editor): boolean {
  const blocks = selectedBlocks(editor.state.selection);
  return blocks.length > 0 && select(editor, blocks[0].from, blocks.at(-1)!.to);
}

/** 화면에 보이는 순서로 다음(이전) 블록. 닫힌 탭의 블록은 건너뛴다 */
function nextBlock({ state, view }: Editor, from: number, direction: -1 | 1): Block | undefined {
  const isAhead = (block: Block) => (direction < 0 ? block.from < from : block.from >= from) && boxOf(view, block) !== null;
  const blocks = allBlocks(state.doc);
  return direction < 0 ? blocks.findLast(isAhead) : blocks.find(isAhead);
}

/** 고른 블록의 위나 아래 블록으로 옮겨 간다 */
function moveTo(editor: Editor, direction: -1 | 1): boolean {
  const blocks = selectedBlocks(editor.state.selection);
  const next = direction < 0 ? nextBlock(editor, blocks[0].from, -1) : nextBlock(editor, blocks.at(-1)!.from + 1, 1);
  return !next || select(editor, next.from, next.to);
}

/** 위나 아래로 한 블록 더 고른다. 반대쪽으로 골라 온 중이면 하나 덜 고른다 */
function extend(editor: Editor, direction: -1 | 1): boolean {
  const { selection } = editor.state;
  // 글자를 고르는 중이면 원래대로 글자를 더 고른다
  if (!isWholeBlock(selection)) return false;
  const blocks = selectedBlocks(selection);
  const [first, last] = [blocks[0], blocks.at(-1)!];
  const backward = selection instanceof BlockSelection && selection.backward;
  if (blocks.length > 1 && backward !== direction < 0) {
    return direction < 0 ? select(editor, first.from, blocks.at(-2)!.to) : select(editor, blocks[1].from, last.to, true);
  }
  const next = nextBlock(editor, direction < 0 ? first.from : last.to, direction);
  if (!next) return true;
  return direction < 0 ? select(editor, next.from, last.to, true) : select(editor, first.from, next.to);
}

/** 이미지를 눌러 고른 것처럼 블록 하나를 통째로 골랐으면 빈 줄을 남기지 않고 블록째 지운다 */
const deleteWhole = ({ editor }: { editor: Editor }) => isWholeBlock(editor.state.selection) && editor.commands.deleteBlock();

/** 블록 선택: Esc, 여백에서 끌기, Ctrl+A */
export const BlockSelecting = Extension.create({
  name: 'blockSelecting',
  addKeyboardShortcuts() {
    return {
      Escape: ({ editor }) => !isBlockSelection(editor) && selectCurrent(editor),
      // 다시 글을 쓴다
      Enter: ({ editor }) => {
        if (!isBlockSelection(editor)) return false;
        const { doc, selection, tr } = editor.state;
        editor.view.dispatch(tr.setSelection(Selection.near(doc.resolve(selection.to), -1)));
        return true;
      },
      ArrowUp: ({ editor }) => isBlockSelection(editor) && moveTo(editor, -1),
      ArrowDown: ({ editor }) => isBlockSelection(editor) && moveTo(editor, 1),
      'Shift-ArrowUp': ({ editor }) => extend(editor, -1),
      'Shift-ArrowDown': ({ editor }) => extend(editor, 1),
      Backspace: deleteWhole,
      Delete: deleteWhole,
      // 처음에는 이 블록의 글자, 다시 누르면 문서 전체
      'Mod-a': ({ editor }) => {
        const { doc, selection, tr } = editor.state;
        const { $from, $to } = selection;
        const start = $from.start();
        const end = $from.end();
        const whole = !$from.sameParent($to) || (selection.from === start && selection.to === end) || !$from.parent.isTextblock || start === end;
        editor.view.dispatch(tr.setSelection(whole ? new AllSelection(doc) : TextSelection.create(doc, start, end)));
        return true;
      },
    };
  },
  addProseMirrorPlugins() {
    const { editor } = this;
    return [
      new Plugin({
        props: {
          attributes: ({ selection }): Record<string, string> => (selection instanceof BlockSelection ? { class: 'dd-selecting-blocks' } : {}),
          decorations: ({ doc, selection }) =>
            selection instanceof BlockSelection
              ? DecorationSet.create(doc, selection.blocks.map(({ from, to }) => Decoration.node(from, to, { class: 'dd-selected-block' })))
              : null,
          handleDOMEvents: {
            // 글자가 아닌 여백을 눌러 끌면 지나간 블록을 모두 고른다
            mousedown: (view, event) => {
              if (event.button !== 0 || event.target !== view.dom || !editor.isEditable) return false;
              const first = blockAtHeight(view, event.clientY);
              if (!first) return false;
              const onMove = (move: MouseEvent) => {
                const last = blockAtHeight(view, move.clientY);
                if (!last || Math.abs(move.clientY - event.clientY) < 4) return;
                const { doc, tr } = view.state;
                view.dispatch(tr.setSelection(BlockSelection.create(doc, Math.min(first.from, last.from), Math.max(first.to, last.to), last.from < first.from)));
              };
              window.addEventListener('mousemove', onMove);
              window.addEventListener('mouseup', () => window.removeEventListener('mousemove', onMove), { once: true });
              return false;
            },
          },
        },
      }),
    ];
  },
});

/** 화면에서의 자리. 닫힌 탭처럼 보이지 않으면 null */
function boxOf(view: EditorView, { from }: Block): DOMRect | null {
  const dom = view.nodeDOM(from);
  const box = dom instanceof HTMLElement ? dom.getBoundingClientRect() : null;
  return box && box.height > 0 ? box : null;
}

/** 이 높이에 있는 가장 안쪽 블록. 열과 탭은 틀째 고른다 */
function blockAtHeight(view: EditorView, y: number): Block | null {
  let found: Block | null = null;
  let blocks = childBlocks(view.state.doc, 0);
  while (blocks.length > 0) {
    const above = blocks.findLast((block) => (boxOf(view, block)?.top ?? Infinity) <= y);
    const next: Block | null = above ?? (found ? null : blocks[0]);
    if (!next) break;
    found = next;
    blocks = isFrame(next.node) ? [] : childBlocks(next.node, next.from + 1);
  }
  return found;
}
