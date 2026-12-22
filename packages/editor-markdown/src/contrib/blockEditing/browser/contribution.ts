import type { ViewContribution } from '../../../browser/viewContribution';
import { BlockSelecting } from './BlockSelecting';

/** 블록 선택 */
export const blockEditingView: ViewContribution = {
  name: 'blockEditing',
  extensions: [BlockSelecting],
};
