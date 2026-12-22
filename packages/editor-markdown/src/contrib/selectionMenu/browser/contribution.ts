import type { ViewContribution } from '../../../browser/viewContribution';
import { selectionMenu } from './SelectionMenu';

/** 글자를 고르면 뜨는 메뉴 */
export const selectionMenuView: ViewContribution = {
  name: 'selectionMenu',
  extensions: ({ menuItems }) => [selectionMenu(menuItems)],
};
