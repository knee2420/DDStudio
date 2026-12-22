import type { ViewContribution } from '../../../browser/viewContribution';
import { openTabsPlugin } from './openTabs';
import { tabsWithView, tabWithView } from './TabsView';

/** 탭 */
export const tabsView: ViewContribution = {
  name: 'tabs',
  blocks: { tabs: tabsWithView, tab: tabWithView },
  extensions: [openTabsPlugin],
};
