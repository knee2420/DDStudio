import type { ViewContribution } from '../../../browser/viewContribution';
import { TableControls, TableAddRow, TableAddColumn } from './TableControls';

/** 표 위의 버튼 */
export const tableView: ViewContribution = {
  name: 'table',
  extensions: [TableControls, TableAddRow, TableAddColumn],
};
