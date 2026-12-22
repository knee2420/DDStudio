import { useState } from 'react';
import { Button } from '../../src/core/inputs/button';
import { Select } from '../../src/core/inputs/select';
import { Toolbar, ToolbarGroup, ToolbarSeparator } from '../../src/core/layout/toolbar';
import { StyleSpec } from '../StyleSpec';
import type { Story, StoryContext } from '../story';

const BLOCKS = [
  { value: 'paragraph', label: '문단' },
  { value: 'h1', label: '제목 1' },
  { value: 'callout', label: '콜아웃' },
];

function ToolbarBook({ revision, log }: StoryContext) {
  const [active, setActive] = useState<string[]>(['bold']);
  const [block, setBlock] = useState('paragraph');

  const toggle = (name: string) => {
    setActive((prev) => (prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]));
    log('Toolbar.toggle', name);
  };

  return (
    <StyleSpec
      label="Toolbar — Floating Surface"
      selector="[role='toolbar']"
      revision={revision}
      tokens={['--dd-background', '--dd-border', '--dd-radius', '--dd-shadow', '--dd-ui-size']}
      properties={['padding', 'gap', 'border-radius', 'background-color', 'box-shadow']}
    >
      <Toolbar surface="floating" aria-label="서식 도구 막대">
        <Select
          ariaLabel="블록 바꾸기"
          size="sm"
          options={BLOCKS}
          value={block}
          onValueChange={(next) => {
            setBlock(next);
            log('Toolbar.turnInto', next);
          }}
        />
        <ToolbarSeparator />
        <ToolbarGroup>
          {[
            ['bold', 'B'],
            ['italic', 'I'],
            ['underline', 'U'],
            ['code', '<>'],
          ].map(([name, label]) => (
            <Button key={name} size="sm" pressed={active.includes(name)} onClick={() => toggle(name)}>
              {label}
            </Button>
          ))}
        </ToolbarGroup>
      </Toolbar>
    </StyleSpec>
  );
}

const story: Story = {
  id: 'toolbar',
  group: 'core-layout',
  order: 32,
  title: 'Toolbar',
  description: '그룹 구분선을 포함한 가로 도구 막대입니다.',
  importPath: "import { Toolbar, ToolbarGroup, ToolbarSeparator } from 'design-kit/core/layout/toolbar';",
  render: (ctx) => <ToolbarBook {...ctx} />,
};

export default story;
