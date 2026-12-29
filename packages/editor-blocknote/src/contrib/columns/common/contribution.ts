import { insertBlock } from '../../../common/blockActions';
import { blockWithoutView } from '../../../common/blockSpec';
import type { Contribution, DocumentEditor } from '../../../common/DocumentEditor';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { columnConfig, ColumnCommands, columnRules, columnsConfig, StoredColumn, StoredColumns } from './Columns';

/** 열 나누기 */
export const columns: Contribution = {
  name: 'columns',
  blocks: { columns: blockWithoutView(columnsConfig), column: blockWithoutView(columnConfig, columnRules) },
  extensions: [tiptapExtension(ColumnCommands)],
  storage: [StoredColumn, StoredColumns],
  menuItems: ([2, 3, 4, 5] as const).map((count) => ({
    id: `columns${count}`,
    group: 'layout',
    label: `block.columns${count}`,
    icon: '▥',
    keywords: ['column', `${count}열`],
    turnInto: (editor: DocumentEditor) => void editor.commands.wrapInColumns(count),
    run: (editor: DocumentEditor) => insertBlock(editor, { type: 'columns', children: Array.from({ length: count }, () => ({ type: 'column', children: [{ type: 'paragraph' }] })) }),
  })),
};
