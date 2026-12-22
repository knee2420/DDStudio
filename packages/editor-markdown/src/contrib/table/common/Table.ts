import { Extension, findParentNodeClosestToPos } from '@tiptap/core';
import { Table as TiptapTable, TableCell as TiptapTableCell, TableHeader as TiptapTableHeader, TableRow } from '@tiptap/extension-table';
import { htmlTableTokenizer, renderTable } from './tableMarkdown';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    tableColumn: {
      /** 커서가 든 열의 모든 셀을 맞춘다. 이미 그렇게 맞춰져 있으면 푼다. Markdown 표의 맞춤은 열 단위다 */
      alignTableColumn: (align: 'left' | 'center' | 'right') => ReturnType;
    };
  }
}

/** 고를 수 있는 셀 색. 파일에는 이름만 남고, 실제 색은 tokens.css의 --dd-cell-<이름>이 정한다 */
export const CELL_COLORS = ['gray', 'orange', 'yellow', 'green', 'blue', 'purple', 'red'] as const;

const color = {
  default: null,
  parseHTML: (element: HTMLElement) => element.dataset.color ?? null,
  renderHTML: ({ color: name }: Record<string, string | null>) => (name ? { 'data-color': name } : {}),
};

export { TableRow };

export const TableCell = TiptapTableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), color };
  },
});

export const TableHeader = TiptapTableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), color };
  },
});

export const Table = TiptapTable.extend({
  renderMarkdown: (node, helpers) => renderTable(node, helpers),
  addCommands() {
    return {
      ...this.parent?.(),
      alignTableColumn: (align) => ({ tr, dispatch }) => {
        const { $from } = tr.selection;
        const table = findParentNodeClosestToPos($from, (node) => node.type.name === 'table');
        if (!table) return false;
        if (!dispatch) return true;
        const column = $from.index(table.depth + 1);
        const current = table.node.child($from.index(table.depth)).child(column).attrs.align;
        table.node.forEach((row, rowOffset) =>
          row.forEach((_cell, cellOffset, index) => {
            if (index === column) tr.setNodeAttribute(table.start + rowOffset + 1 + cellOffset, 'align', current === align ? null : align);
          }),
        );
        return true;
      },
    };
  },
}).configure({ resizable: false });

/** 헤더 열, 병합, 색이 있는 표를 읽는다 (tableMarkdown.ts) */
export const HtmlTable = Extension.create({
  name: 'htmlTable',
  markdownTokenizer: htmlTableTokenizer,
  parseMarkdown: (token, helpers) => ({
    type: 'table',
    content: token.rows.map((row: { cells: { header: boolean; attrs: object; tokens: [] }[] }) => ({
      type: 'tableRow',
      content: row.cells.map(({ header, attrs, tokens }) => {
        const content = helpers.parseChildren(tokens);
        return { type: header ? 'tableHeader' : 'tableCell', attrs, content: content.length ? content : [{ type: 'paragraph' }] };
      }),
    })),
  }),
});
