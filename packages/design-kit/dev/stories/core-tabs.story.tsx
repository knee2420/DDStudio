import { useState } from 'react';
import { Button } from '../../src/core/inputs/button';
import { Tabs, type TabItem } from '../../src/core/layout/tabs';
import { StyleSpec } from '../StyleSpec';
import type { Story, StoryContext } from '../story';

function TabsBook({ revision, log }: StoryContext) {
  const [items, setItems] = useState<TabItem[]>([
    { value: 'win', label: 'Windows', content: <div>Windows 탭 본문</div> },
    { value: 'mac', label: 'macOS', content: <div>macOS 탭 본문</div> },
  ]);
  const [value, setValue] = useState('win');

  const add = () => {
    const next = `tab-${items.length + 1}`;
    setItems((prev) => [...prev, { value: next, label: `탭 ${prev.length + 1}`, content: <div>새 탭 본문</div> }]);
    setValue(next);
    log('Tabs.add', next);
  };

  return (
    <StyleSpec
      label="Tabs — 활성 탭 & 트레일링 버튼"
      selector="[role='tab'][data-active]"
      revision={revision}
      tokens={['--dd-accent', '--dd-border', '--dd-text', '--dd-muted', '--dd-ui-size']}
      properties={['padding', 'font-size', 'font-weight', 'color', 'box-shadow']}
    >
      <Tabs
        items={items}
        value={value}
        onValueChange={(next) => {
          setValue(next);
          log('Tabs.change', next);
        }}
        trailing={
          <Button variant="icon" size="sm" aria-label="탭 추가" onClick={add}>
            +
          </Button>
        }
      />
    </StyleSpec>
  );
}

const story: Story = {
  id: 'tabs',
  group: 'core-layout',
  order: 31,
  title: 'Tabs',
  description: '@base-ui/react 기반 탭 조각입니다.',
  importPath: "import { Tabs } from 'design-kit/core/layout/tabs';",
  render: (ctx) => <TabsBook {...ctx} />,
};

export default story;
