import { insertBlock } from '../../../common/blockActions';
import { blockWithoutView } from '../../../common/blockSpec';
import type { Contribution } from '../../../common/DocumentEditor';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { newTab, StoredTab, StoredTabs, TabCommands, tabConfig, tabRules, tabsConfig } from './Tabs';

/** 탭 */
export const tabs: Contribution = {
  name: 'tabs',
  blocks: { tabs: blockWithoutView(tabsConfig), tab: blockWithoutView(tabConfig, tabRules) },
  extensions: [tiptapExtension(TabCommands)],
  storage: [StoredTab, StoredTabs],
  menuItems: [{ id: 'tabs', group: 'layout', label: 'block.tabs', icon: '⊓', keywords: ['tab'], run: (editor) => insertBlock(editor, { type: 'tabs', children: [newTab('1'), newTab('2')] }) }],
};
