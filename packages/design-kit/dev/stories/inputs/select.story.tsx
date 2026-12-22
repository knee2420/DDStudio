import { Select } from '../../../src/core/inputs/select';
import type { StoryMeta } from '../../story';

const LANGUAGES = [
  { label: 'TypeScript', value: 'ts' },
  { label: 'JavaScript', value: 'js' },
  { label: 'Markdown', value: 'md' },
  { label: 'JSON', value: 'json' },
  { label: 'CSS', value: 'css' },
];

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
    '--anchor-width, --available-height 변수로 팝업 폭과 최대 높이를 제어합니다.',
  ],
  render: (log) => (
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
  ),
};

export default story;
