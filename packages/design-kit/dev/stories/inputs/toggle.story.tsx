import { Bold, Italic, Underline } from 'lucide-react';
import { Toggle, ToggleGroup } from '../../../src/core/inputs/toggle';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'inputs',
  order: 2,
  title: 'Toggle / ToggleGroup',
  tier: 'Tier 1',
  basePart: '@base-ui/react/toggle, @base-ui/react/toggle-group',
  exportPath: "import { Toggle, ToggleGroup } from 'design-kit/core/inputs/toggle';",
  description: '툴바 서식·정렬·뷰 모드 전환 버튼 묶음.',
  propsSpec: [
    { name: 'multiple', type: 'boolean', defaultValue: 'false', description: 'ToggleGroup 다중 선택 허용' },
    { name: 'defaultValue', type: 'string[]', description: '초기 눌림 값 목록' },
  ],
  render: (log) => (
    <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
      <Toggle aria-label="고정" onPressedChange={(pressed) => log(`Single toggle: ${pressed}`)}>고정</Toggle>
      <ToggleGroup multiple defaultValue={['bold']} onValueChange={(v) => log(`ToggleGroup: ${JSON.stringify(v)}`)}>
        <Toggle value="bold" aria-label="굵게"><Bold size={14} /></Toggle>
        <Toggle value="italic" aria-label="기울임"><Italic size={14} /></Toggle>
        <Toggle value="underline" aria-label="밑줄"><Underline size={14} /></Toggle>
      </ToggleGroup>
    </div>
  ),
};

export default story;
