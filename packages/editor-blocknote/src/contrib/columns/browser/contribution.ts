import type { ViewContribution } from '../../../browser/viewContribution';
import { columnsWithView, columnWithView } from './ColumnsView';

/** 열 나누기 */
export const columnsView: ViewContribution = {
  name: 'columns',
  blocks: { columns: columnsWithView, column: columnWithView },
};
