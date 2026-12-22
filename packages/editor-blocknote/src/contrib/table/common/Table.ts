import { Extension, type JSONContent } from '@tiptap/core';
import { Table as TiptapTable, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import type { BlockShape, Reading, Writing } from '../../../common/markdown/blockShape';
import { htmlTableTokenizer, renderTable } from './tableMarkdown';

// 저장 표기의 맞춤(align) ↔ BlockNote의 맞춤(textAlignment)

const alignAttrs = (align?: string | null) => ({ textAlignment: align ?? 'left', leftAligned: align === 'left' });
export const alignOf = ({ textAlignment, leftAligned }: Record<string, unknown>) => (textAlignment !== 'left' ? (textAlignment as string) : leftAligned ? 'left' : null);

/** 저장한 표 → 표 블록. BlockNote의 셀에는 글만 들어가므로 목록 같은 블록이 든 표는 원문으로 보여 준다 */
export function readTable(table: JSONContent, to: Reading): BlockShape[] {
  const cells = table.content!.flatMap((row) => row.content ?? []);
  if (cells.some((cell) => cell.content?.some(({ type }) => type !== 'paragraph'))) return [{ type: 'rawBlock', content: [{ type: 'text', text: to.markdown(table) }] }];
  const readCell = ({ type, attrs = {}, content = [] }: JSONContent): JSONContent => ({
    type,
    attrs: { colspan: attrs.colspan ?? 1, rowspan: attrs.rowspan ?? 1, ...(attrs.color && { backgroundColor: attrs.color }), ...alignAttrs(attrs.align) },
    content: content.map((paragraph) => ({ type: 'tableParagraph', content: to.inline(paragraph.content) })),
  });
  return [{ type: 'table', content: table.content!.map((row) => ({ type: 'tableRow', content: row.content?.map(readCell) })) }];
}

/** 표 블록 → 저장할 표 */
export function writeTable({ content = [] }: BlockShape, to: Writing): JSONContent {
  const writeCell = ({ type, attrs = {}, content = [] }: JSONContent): JSONContent => ({
    type,
    attrs: { colspan: attrs.colspan, rowspan: attrs.rowspan, color: attrs.backgroundColor === 'default' ? null : attrs.backgroundColor, align: alignOf(attrs) },
    content: content.map((paragraph) => ({ type: 'paragraph', content: to.inline(paragraph.content) })),
  });
  return { type: 'table', content: content.map((row) => ({ type: 'tableRow', content: row.content?.map(writeCell) })) };
}

const StoredTable = TiptapTable.extend({ renderMarkdown: (node, helpers) => renderTable(node, helpers) });

/** 헤더 열, 병합, 색이 있는 표를 읽는다 (tableMarkdown.ts) */
const StoredHtmlTable = Extension.create({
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

export const tableStorage = [StoredHtmlTable, StoredTable, TableRow, TableHeader, TableCell];
