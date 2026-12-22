import type { ViewContribution } from '../../../browser/viewContribution';
import { BlockSelection } from './BlockSelection';

/** 블록 선택 */
export const blockEditingView: ViewContribution = {
  name: 'blockEditing',
  extensions: [BlockSelection],
};
