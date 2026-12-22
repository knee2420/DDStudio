import { Button } from '../../src/core/inputs/button';
import { Tooltip } from '../../src/core/overlays/tooltip';
import { StyleSpec } from '../StyleSpec';
import type { Story } from '../story';

const story: Story = {
  id: 'tooltip',
  group: 'core-overlays',
  order: 22,
  title: 'Tooltip',
  description: '@base-ui/react 기반 툴팁입니다. 버튼 위에 마우스를 올리면 역전 배경(--dd-text / --dd-background)으로 뜹니다.',
  importPath: "import { Tooltip } from 'design-kit/core/overlays/tooltip';",
  render: ({ revision }) => (
    <StyleSpec
      label="Tooltip — 4방향 배치"
      selector="button"
      revision={revision}
      tokens={['--dd-text', '--dd-background', '--dd-radius-sm', '--dd-z-tooltip', '--dd-ui-size-small']}
      properties={['min-height', 'font-size', 'border-radius']}
    >
      <div className="sb-row">
        <Tooltip content="위쪽 툴팁 (Ctrl+B)" side="top" delay={80}>
          <Button variant="subtle">Top</Button>
        </Tooltip>
        <Tooltip content="아래쪽 툴팁" side="bottom" delay={80}>
          <Button variant="subtle">Bottom</Button>
        </Tooltip>
        <Tooltip content="왼쪽 툴팁" side="left" delay={80}>
          <Button variant="subtle">Left</Button>
        </Tooltip>
        <Tooltip content="오른쪽 툴팁" side="right" delay={80}>
          <Button variant="subtle">Right</Button>
        </Tooltip>
      </div>
    </StyleSpec>
  ),
};

export default story;
