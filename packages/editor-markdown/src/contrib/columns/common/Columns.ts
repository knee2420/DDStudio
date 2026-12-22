import { findParentNodeClosestToPos, mergeAttributes, Node } from '@tiptap/core';
import { containerBlock } from '../../../common/markdown/tiptapNotation';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    columns: {
      /** 열의 너비 비율(%)을 왼쪽부터 정한다. pos는 열 나누기의 위치. 없으면 커서가 든 것 */
      setColumnWidths: (options: { widths: number[]; pos?: number }) => ReturnType;
    };
  }
}

export const emptyColumn = { type: 'column', content: [{ type: 'paragraph' }] };

/** 열 하나 */
export const Column = Node.create({
  name: 'column',
  content: 'block+',
  isolating: true,
  defining: true,
  addAttributes: () => ({
    /** 너비 비율(%). 비어 있으면 똑같이 나눈다 */
    width: {
      default: null,
      parseHTML: (element) => element.dataset.width ?? null,
      renderHTML: ({ width }) => (width ? { 'data-width': width, style: `flex-grow: ${Number(width) || 1}` } : {}),
    },
  }),
  parseHTML: () => [{ tag: 'div[data-column]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes({ 'data-column': '', class: 'dd-column' }, HTMLAttributes), 0],
  ...containerBlock('column', ['width']),
});

/** 열 나누기. `:::columns` 안에 `:::column`을 둔다 */
export const Columns = Node.create({
  name: 'columns',
  group: 'block',
  content: 'column{2,}',
  isolating: true,
  parseHTML: () => [{ tag: 'div[data-columns]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes({ 'data-columns': '', class: 'dd-columns' }, HTMLAttributes), 0],
  ...containerBlock('columns', [], [emptyColumn, emptyColumn]),
  addCommands: () => ({
    setColumnWidths: ({ widths, pos }) => ({ tr, dispatch }) => {
      const at = pos ?? findParentNodeClosestToPos(tr.selection.$from, (node) => node.type.name === 'columns')?.pos;
      const columns = at === undefined ? null : tr.doc.nodeAt(at);
      if (columns?.type.name !== 'columns' || columns.childCount !== widths.length) return false;
      if (dispatch) columns.forEach((_column, offset, index) => tr.setNodeAttribute(at! + 1 + offset, 'width', String(widths[index])));
      return true;
    },
  }),
  addKeyboardShortcuts: () => ({
    // 빈 열의 맨 앞에서 지우면 그 열을 없앤다. 하나만 남으면 열 나누기를 푼다
    Backspace: ({ editor }) => {
      const { $from, empty } = editor.state.selection;
      if (!empty || $from.parent.content.size > 0 || $from.depth < 3 || $from.node(-1).type.name !== 'column') return false;
      const column = $from.node(-1);
      const columns = $from.node(-2);
      if (column.childCount > 1) return false;
      return editor.commands.command(({ tr }) => {
        if (columns.childCount > 2) tr.delete($from.before(-1), $from.after(-1));
        else tr.replaceWith($from.before(-2), $from.after(-2), columns.child($from.index(-2) === 0 ? 1 : 0).content);
        return true;
      });
    },
  }),
});
