import type { ViewContribution } from '../../../browser/viewContribution';
import { TabsWithView } from './TabsView';

/** 탭 */
export const tabsView: ViewContribution = {
  name: 'tabs',
  extensions: [TabsWithView],
};
