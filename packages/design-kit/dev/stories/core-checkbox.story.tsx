import { useState } from 'react';
import { Checkbox } from '../../src/core/inputs/checkbox';
import { StyleSpec } from '../StyleSpec';
import type { Story, StoryContext } from '../story';

function CheckboxBook({ revision, log }: StoryContext) {
  const [checked, setChecked] = useState(true);
  const [suggesting, setSuggesting] = useState(false);

  return (
    <div className="sb-stack">
      <StyleSpec
        label="Checkbox — Checked"
        selector="[role='checkbox']"
        revision={revision}
        tokens={['--dd-accent', '--dd-on-color', '--dd-border']}
        properties={['width', 'height', 'border-radius', 'background-color', 'border-color']}
      >
        <div className="sb-stack">
          <Checkbox
            label="완료된 항목 (Checked)"
            checked={checked}
            onCheckedChange={(next) => {
              setChecked(next);
              log('Checkbox.checked', String(next));
            }}
          />
          <Checkbox
            label="제안 모드 토글"
            checked={suggesting}
            onCheckedChange={(next) => {
              setSuggesting(next);
              log('Checkbox.suggesting', String(next));
            }}
          />
          <Checkbox label="비활성화" checked disabled />
        </div>
      </StyleSpec>
    </div>
  );
}

const story: Story = {
  id: 'checkbox',
  group: 'core-inputs',
  order: 13,
  title: 'Checkbox',
  description: '@base-ui/react 기반 체크박스입니다.',
  importPath: "import { Checkbox } from 'design-kit/core/inputs/checkbox';",
  render: (ctx) => <CheckboxBook {...ctx} />,
};

export default story;
