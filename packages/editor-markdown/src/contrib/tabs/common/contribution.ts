import type { Contribution } from '../../../common/contribution';
import { newTab, Tab, Tabs } from './Tabs';

/** 탭 */
export const tabs: Contribution = {
  name: 'tabs',
  extensions: [Tab, Tabs],
  menuItems: [
    {
      id: 'tabs',
      group: 'layout',
      label: 'block.tabs',
      icon: '⊓',
      keywords: ['tab'],
      run: (editor) => editor.commands.insertContent({ type: 'tabs', content: [newTab('1'), newTab('2')] }),
    },
  ],
};
