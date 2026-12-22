import type { TableContent } from '@blocknote/core';
import { editMarkdown } from '../../../../test/editMarkdown';

export const TABLE = '| a | b |\n| --- | --- |\n| c | d |\n';

type Table = TableContent<any, any>;
type Cell = Exclude<Table['rows'][number]['cells'][number], string | unknown[]>;

/** 표의 내용을 BlockNote의 API로 고치고 저장한다. cells는 지금 셀들이다 */
export const editTable = (change: (content: Table, cells: Cell[][]) => Partial<Table>, markdown = TABLE): string =>
  editMarkdown(markdown, (editor) => {
    const [table] = editor.document;
    const content = structuredClone(table.content) as Table;
    editor.updateBlock(table, { content: { ...content, ...change(content, content.rows.map(({ cells }) => cells as Cell[])) } });
  });

/** 저장한 것을 다시 읽어 저장한다. 같아야 한다 */
export const reopened = (markdown: string): string => editMarkdown(markdown, () => {});
