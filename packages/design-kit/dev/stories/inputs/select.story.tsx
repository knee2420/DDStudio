import { useState } from 'react';
import { OptionSelect, Select } from '../../../src/core/inputs/select';
import type { StoryMeta } from '../../story';

const LANGUAGES = [
  { label: 'TypeScript', value: 'ts' },
  { label: 'JavaScript', value: 'js' },
  { label: 'Markdown', value: 'md' },
  { label: 'JSON', value: 'json' },
  { label: 'CSS', value: 'css' },
];

function Short({ log }: { log: (message: string) => void }) {
  const [value, setValue] = useState('ts');
  return <OptionSelect label="짧게 쓰는 선택" value={value} options={LANGUAGES} onChange={(next) => { setValue(next); log(`OptionSelect: ${next}`); }} />;
}

const story: StoryMeta = {
  group: 'inputs',
  order: 4,
  title: 'Select',
  tier: 'Tier 1',
  basePart: '@base-ui/react/select',
  exportPath: "import { Select } from 'design-kit/core/inputs/select';",
  description: '단일 옵션 선택 드롭다운 (alignItemWithTrigger=false 기본 적용).',
  tuningNotes: [
    'Select.Positioner 에 alignItemWithTrigger=false 를 기본 적용해 트리거 아래로 깔끔하게 펼쳐집니다.',
    '정해진 것 가운데 고르기만 하면 OptionSelect 하나로 씁니다.',
    '--anchor-width, --available-height 변수로 팝업 폭과 최대 높이를 제어합니다.',
  ],
  render: (log) => (
    <div style={{ display: 'flex', gap: '8px' }}>
    <Short log={log} />
    <Select.Root defaultValue="ts" onValueChange={(v) => log(`Select: ${v}`)}>
      <Select.Trigger aria-label="언어 선택">
        <Select.Value />
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner>
          <Select.Popup>
            <Select.List>
              {LANGUAGES.map((lang) => (
                <Select.Item key={lang.value} value={lang.value}>
                  {lang.label}
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
    </div>
  ),
};

export default story;
