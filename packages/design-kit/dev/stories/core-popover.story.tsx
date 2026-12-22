import { useState } from 'react';
import { Button } from '../../src/core/inputs/button';
import { Input } from '../../src/core/inputs/input';
import { Popover, type PopoverSide } from '../../src/core/overlays/popover';
import { StyleSpec } from '../StyleSpec';
import type { Story, StoryContext } from '../story';

function PopoverBook({ revision, log }: StoryContext) {
  const [side, setSide] = useState<PopoverSide>('bottom');
  const [url, setUrl] = useState('https://example.com');
  const [open, setOpen] = useState(false);

  return (
    <StyleSpec
      label="Popover — Floating Surface"
      selector="button"
      revision={revision}
      tokens={['--dd-background', '--dd-shadow', '--dd-radius', '--dd-z-popover', '--dd-space-3']}
      properties={['min-height', 'border-radius', 'font-size']}
    >
      <div>
        <Popover
          open={open}
          side={side}
          onOpenChange={(next) => {
            setOpen(next);
            log('Popover.open', String(next));
          }}
          trigger={<Button variant="subtle">팝오버 열기 ({side})</Button>}
        >
          <form
            className="sb-row"
            onSubmit={(event) => {
              event.preventDefault();
              log('Popover.submit', url);
              setOpen(false);
            }}
          >
            <Input size="sm" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="주소" />
            <Button type="submit" variant="primary" size="sm">
              적용
            </Button>
          </form>
        </Popover>
        <div className="sb-controls">
          <label>
            side
            <select value={side} onChange={(e) => setSide(e.target.value as PopoverSide)}>
              <option value="top">top</option>
              <option value="bottom">bottom</option>
              <option value="left">left</option>
              <option value="right">right</option>
            </select>
          </label>
        </div>
      </div>
    </StyleSpec>
  );
}

const story: Story = {
  id: 'popover',
  group: 'core-overlays',
  order: 21,
  title: 'Popover',
  description: '@base-ui/react 기반 플로팅 표면입니다.',
  importPath: "import { Popover } from 'design-kit/core/overlays/popover';",
  render: (ctx) => <PopoverBook {...ctx} />,
};

export default story;
