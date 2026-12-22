import { useState } from 'react';
import { Button, type ButtonSize, type ButtonVariant } from '../../src/core/inputs/button';
import { StyleSpec } from '../StyleSpec';
import type { Story, StoryContext } from '../story';

const VARIANTS: ButtonVariant[] = ['ghost', 'subtle', 'primary', 'danger', 'icon', 'swatch'];

function ButtonBook({ revision, log }: StoryContext) {
  const [variant, setVariant] = useState<ButtonVariant>('primary');
  const [size, setSize] = useState<ButtonSize>('md');
  const [pressed, setPressed] = useState(false);
  const [disabled, setDisabled] = useState(false);

  return (
    <div className="sb-stack">
      <StyleSpec
        label="Button — Primary (md)"
        selector="button"
        revision={revision}
        tokens={['--dd-accent', '--dd-on-color', '--dd-control-height', '--dd-radius-sm', '--dd-ui-size']}
        properties={['min-height', 'padding', 'font-size', 'border-radius', 'background-color', 'color']}
      >
        <Button variant="primary" onClick={() => log('Button.click', 'primary')}>
          적용하기
        </Button>
      </StyleSpec>

      <StyleSpec
        label="Button — Subtle & Ghost & Danger & Pressed"
        selector="button[data-variant='subtle']"
        revision={revision}
        tokens={['--dd-panel', '--dd-border', '--dd-hover', '--dd-accent-soft', '--dd-delete-soft']}
        properties={['min-height', 'padding', 'border-radius', 'background-color', 'box-shadow']}
      >
        <div className="sb-row">
          <Button variant="ghost" onClick={() => log('Button.click', 'ghost')}>
            Ghost
          </Button>
          <Button variant="subtle" onClick={() => log('Button.click', 'subtle')}>
            Subtle
          </Button>
          <Button variant="danger" onClick={() => log('Button.click', 'danger')}>
            Danger
          </Button>
          <Button variant="icon" aria-label="추가" onClick={() => log('Button.click', 'icon')}>
            +
          </Button>
          <Button variant="ghost" pressed onClick={() => log('Button.click', 'pressed')}>
            Pressed
          </Button>
          <Button variant="subtle" disabled>
            Disabled
          </Button>
        </div>
      </StyleSpec>

      <section className="sb-section">
        <h2 className="sb-section-title">Interactive Playground</h2>
        <div className="sb-row">
          <Button
            variant={variant}
            size={size}
            pressed={pressed}
            disabled={disabled}
            onClick={() => {
              setPressed((prev) => !prev);
              log('Button.click', `variant=${variant}, size=${size}`);
            }}
          >
            {variant === 'swatch' ? 'A' : variant === 'icon' ? '⋮⋮' : '실행 버튼'}
          </Button>
        </div>
        <div className="sb-controls">
          <label>
            variant
            <select value={variant} onChange={(e) => setVariant(e.target.value as ButtonVariant)}>
              {VARIANTS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            size
            <select value={size} onChange={(e) => setSize(e.target.value as ButtonSize)}>
              <option value="sm">sm</option>
              <option value="md">md</option>
            </select>
          </label>
          <label>
            <input type="checkbox" checked={pressed} onChange={(e) => setPressed(e.target.checked)} />
            pressed
          </label>
          <label>
            <input type="checkbox" checked={disabled} onChange={(e) => setDisabled(e.target.checked)} />
            disabled
          </label>
        </div>
      </section>
    </div>
  );
}

const story: Story = {
  id: 'button',
  group: 'core-inputs',
  order: 10,
  title: 'Button',
  description: '전 앱 공통 버튼 조각입니다. Compact 프리셋에서 높이와 좌우 여백이 함께 줄어듭니다.',
  importPath: "import { Button } from 'design-kit/core/inputs/button';",
  render: (ctx) => <ButtonBook {...ctx} />,
};

export default story;
