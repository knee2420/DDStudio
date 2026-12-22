import { useState } from 'react';
import { Menu, type MenuEntry } from '../../src/core/overlays/menu';
import { StyleSpec } from '../StyleSpec';
import type { Story, StoryContext } from '../story';

const ENTRIES: MenuEntry[] = [
  { id: 'h1', group: '텍스트', icon: 'H1', label: '제목 1', detail: '#' },
  { id: 'callout', group: '텍스트', icon: '!', label: '콜아웃', detail: '[!note]' },
  { id: 'table', group: '배치', icon: '⊞', label: '표' },
  { id: 'duplicate', group: '동작', icon: '⧉', label: '복제', detail: 'Ctrl+D' },
  { id: 'delete', group: '동작', icon: '×', label: '삭제', disabled: true },
];

function MenuBook({ revision, log }: StoryContext) {
  const [active, setActive] = useState(0);

  return (
    <StyleSpec
      label="Menu — Grouped Listbox"
      selector=".dk-menu"
      revision={revision}
      tokens={['--dd-background', '--dd-hover', '--dd-muted', '--dd-radius', '--dd-shadow']}
      properties={['border-radius', 'padding', 'background-color', 'box-shadow', 'font-size']}
    >
      <div className="sb-row" style={{ alignItems: 'flex-start' }}>
        <Menu
          ariaLabel="명령 목록"
          entries={ENTRIES}
          activeIndex={active}
          onActiveChange={setActive}
          onSelect={(entry) => log('Menu.select', `${entry.id} (${entry.label})`)}
        />
        <Menu ariaLabel="빈 목록" entries={[]} emptyLabel="일치하는 항목 없음" onSelect={() => {}} />
      </div>
    </StyleSpec>
  );
}

const story: Story = {
  id: 'menu',
  group: 'core-overlays',
  order: 20,
  title: 'Menu',
  description: '/ 메뉴, 자동완성, 블록 메뉴, 컨텍스트 메뉴가 함께 쓰는 그룹형 선택 목록입니다.',
  importPath: "import { Menu } from 'design-kit/core/overlays/menu';",
  render: (ctx) => <MenuBook {...ctx} />,
};

export default story;
