import type { Contribution } from '../../../common/contribution';
import { HtmlTable, Table, TableRow, TableHeader, TableCell } from './Table';

/** 표 */
export const table: Contribution = {
  name: 'table',
  extensions: [HtmlTable, Table, TableRow, TableHeader, TableCell],
  menuItems: [
    { id: 'table', group: 'layout', label: 'block.table', icon: '⊞', keywords: ['table'], run: (editor) => editor.commands.insertTable({ rows: 3, cols: 3, withHeaderRow: true }) },
  ],
};
