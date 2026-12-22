import type { BlockConfig } from '@blocknote/core';
import { Extension, findParentNodeClosestToPos, Node } from '@tiptap/core';
import { containerBlock } from '../../../common/markdown/tiptapNotation';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    columns: {
      /** 열의 너비 비율(%)을 왼쪽부터 정한다. pos는 열 나누기의 위치. 없으면 커서가 든 것 */
      setColumnWidths: (options: { widths: number[]; pos?: number }) => ReturnType;
    };
  }
}

/** 열 나누기. 열이 하나만 남으면 풀린다 */
export const columnsConfig = { type: 'columns', propSchema: {}, content: 'none', layoutOnly: true, children: { allow: ['column'], min: 2 } } as const satisfies BlockConfig;
/** 열 하나. width는 너비 비율(%)이고, 비어 있으면 똑같이 나눈다 */
export const columnConfig = {
  type: 'column',
  propSchema: { width: { default: '' } },
  content: 'none',
  layoutOnly: true,
  placeable: 'namedOnly',
  children: { allow: 'blocks' },
} as const satisfies BlockConfig;
export const columnRules = { meta: { isolating: true, draggable: false } };

export const ColumnCommands = Extension.create({
  name: 'columnCommands',
  addCommands: () => ({
    setColumnWidths: ({ widths, pos }) => ({ tr, dispatch }) => {
      const at = pos ?? findParentNodeClosestToPos(tr.selection.$from, (node) => node.type.name === 'columns')?.pos;
      const columns = at === undefined ? null : tr.doc.nodeAt(at);
      if (columns?.type.name !== 'columns' || columns.childCount !== widths.length) return false;
      if (dispatch) columns.forEach((_column, offset, index) => tr.setNodeAttribute(at! + 1 + offset, 'width', String(widths[index])));
      return true;
    },
  }),
});

const emptyColumn = { type: 'column', content: [{ type: 'paragraph' }] };
export const StoredColumn = Node.create({ name: 'column', ...containerBlock('column', ['width']) });
/** `:::columns` 안에 `:::column`을 둔다 */
export const StoredColumns = Node.create({ name: 'columns', ...containerBlock('columns', [], [emptyColumn, emptyColumn]) });
