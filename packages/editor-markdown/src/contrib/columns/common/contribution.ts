import type { Contribution } from '../../../common/contribution';
import { Column, Columns, emptyColumn } from './Columns';

/** 열 나누기 */
export const columns: Contribution = {
  name: 'columns',
  extensions: [Column, Columns],
  menuItems: ([2, 3] as const).map((count) => ({
    id: `columns${count}`,
    group: 'layout',
    label: `block.columns${count}`,
    icon: '▥',
    keywords: ['column', `${count}열`],
    run: (editor) => editor.commands.insertContent({ type: 'columns', content: Array.from({ length: count }, () => emptyColumn) }),
  })),
};
