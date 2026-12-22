import type { Editor } from '@tiptap/core';
import { NodeRange, NodeRangeSelection } from '@tiptap/extension-node-range';
import { AllSelection, NodeSelection, Plugin, Selection, TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { selectedBlocks } from '../common/BlockCommands';

/** 커서가 있는 블록을 고른다 */
function selectBlock({ state, view }: Editor): boolean {
  const blocks = selectedBlocks(state);
  if (!blocks) return false;
  view.dispatch(state.tr.setSelection(rangeOf(view, blocks.from, blocks.to)));
  return true;
}

const rangeOf = ({ state: { doc } }: EditorView, from: number, to: number) =>
  NodeRangeSelection.create(doc, from, to, doc.resolve(from).depth);

const isBlockSelection = ({ state: { selection } }: Editor) => selection instanceof NodeRangeSelection;

/** 고른 블록의 위나 아래 블록으로 옮겨 간다 */
function moveSelection({ state, view }: Editor, direction: -1 | 1): boolean {
  const { $from, $to } = state.selection;
  const next = direction < 0 ? $from.nodeBefore : $to.nodeAfter;
  if (!next) return true;
  const from = direction < 0 ? $from.pos - next.nodeSize : $to.pos;
  view.dispatch(state.tr.setSelection(rangeOf(view, from, from + next.nodeSize)).scrollIntoView());
  return true;
}

/** 블록 선택: Esc, 여백에서 끌기, Ctrl+A */
export const BlockSelection = NodeRange.extend({
  addKeyboardShortcuts() {
    return {
      Escape: ({ editor }) => !isBlockSelection(editor) && selectBlock(editor),
      // 다시 글을 쓴다
      Enter: ({ editor }) => {
        if (!isBlockSelection(editor)) return false;
        const { doc, selection, tr } = editor.state;
        editor.view.dispatch(tr.setSelection(Selection.near(doc.resolve(selection.to), -1)));
        return true;
      },
      ArrowUp: ({ editor }) => isBlockSelection(editor) && moveSelection(editor, -1),
      ArrowDown: ({ editor }) => isBlockSelection(editor) && moveSelection(editor, 1),
      // 글자를 고르는 중이면 원래대로 글자를 더 고른다
      'Shift-ArrowUp': ({ editor }) => extend(editor, 'extendBackwards'),
      'Shift-ArrowDown': ({ editor }) => extend(editor, 'extendForwards'),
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
      ...(this.parent?.() ?? []),
      new Plugin({
        props: {
          handleDOMEvents: {
            // 글자가 아닌 여백을 눌러 끌면 지나간 블록을 모두 고른다
            mousedown: (view, event) => {
              if (event.button !== 0 || event.target !== view.dom || !editor.isEditable) return false;
              const first = blockAtHeight(view, event.clientY);
              if (!first) return false;
              const onMove = (move: MouseEvent) => {
                const last = blockAtHeight(view, move.clientY);
                if (!last || Math.abs(move.clientY - event.clientY) < 4) return;
                const from = Math.min(first.from, last.from);
                const to = Math.max(first.to, last.to);
                view.dispatch(view.state.tr.setSelection(rangeOf(view, from, to)));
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

function extend(editor: Editor, method: 'extendBackwards' | 'extendForwards'): boolean {
  const { selection, tr } = editor.state;
  if (selection instanceof NodeSelection && selection.node.isBlock) return selectBlock(editor);
  if (!(selection instanceof NodeRangeSelection)) return false;
  editor.view.dispatch(tr.setSelection(selection[method]()).scrollIntoView());
  return true;
}

function blockAtHeight(view: EditorView, y: number): { from: number; to: number } | null {
  let found: { from: number; to: number } | null = null;
  view.state.doc.forEach((node, from) => {
    const rect = (view.nodeDOM(from) as HTMLElement | null)?.getBoundingClientRect?.();
    if (rect && (found === null || rect.top <= y)) found = { from, to: from + node.nodeSize };
  });
  return found;
}
