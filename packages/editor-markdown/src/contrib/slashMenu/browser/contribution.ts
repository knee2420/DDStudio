import type { ViewContribution } from '../../../browser/viewContribution';
import { slashMenu } from './SlashMenu';

/** / 메뉴 */
export const slashMenuView: ViewContribution = {
  name: 'slashMenu',
  extensions: ({ menuItems }) => [slashMenu(menuItems)],
};
