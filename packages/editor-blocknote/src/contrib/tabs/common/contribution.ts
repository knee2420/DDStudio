import { insertBlock } from '../../../common/blockActions';
import { blockWithoutView } from '../../../common/blockSpec';
import type { Contribution } from '../../../common/DocumentEditor';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { newTab, StoredTab, StoredTabs, TabCommands, tabConfig, tabRules, tabsConfig } from './Tabs';

const TABS = ':::tabs\n\n:::tab {title="첫째"}\n\n내용\n\n:::\n\n:::tab {title="둘째"}\n\n내용\n\n:::\n\n:::';

/** 탭 */
export const tabs: Contribution = {
  name: 'tabs',
  syntax: [
    {
      name: 'tabs',
      title: '탭 묶음',
      kind: 'block',
      block: { holdsBlocks: true },
      summary: '여러 탭을 전환하며 보는 레이아웃 틀입니다.',
      example: TABS,
      capabilities: [
        { menu: 'selection', label: '안쪽 블록 툴바 사용', status: 'saved', note: '틀 자체에는 선택 툴바가 없고, 안쪽 각 블록의 SelectionMenu가 뜸' },
        { menu: 'block', label: '복제 · 삭제', status: 'saved', note: '레이아웃 틀이라 전환 메뉴는 숨기고 전체 복제·삭제만 제공' },
      ],
    },
    {
      name: 'tab',
      title: '탭',
      kind: 'block',
      block: { holdsBlocks: true },
      summary: '탭 묶음 안의 개별 탭입니다. 탭 헤더에서 제목을 바꿀 수 있습니다.',
      example: TABS,
      attributes: { title: { words: true } },
      capabilities: [
        { menu: 'selection', label: '안쪽 블록 툴바 사용', status: 'saved', note: '탭 내부 블록의 SelectionMenu가 뜸' },
        { menu: 'block', label: '탭 추가 · 삭제 · 제목 수정', prop: 'title', markdown: 'title="첫째"', status: 'saved', note: '탭 바에서 바꾼 제목과 순서가 그대로 저장' },
      ],
    },
  ],
  blocks: { tabs: blockWithoutView(tabsConfig), tab: blockWithoutView(tabConfig, tabRules) },
  extensions: [tiptapExtension(TabCommands)],
  storage: [StoredTab, StoredTabs],
  menuItems: [{ id: 'tabs', group: 'layout', label: 'block.tabs', icon: '⊓', keywords: ['tab'], run: (editor) => insertBlock(editor, { type: 'tabs', children: [newTab('1'), newTab('2')] }) }],
};
