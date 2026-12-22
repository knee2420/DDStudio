import type { ViewContribution } from '../../../browser/viewContribution';
import { ColumnDragging } from './ColumnDragging';

/** 블록을 옆에 끌어 놓기, 너비 조절 */
export const columnsView: ViewContribution = {
  name: 'columns',
  extensions: [ColumnDragging],
};
