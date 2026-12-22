import { Radio, RadioGroup } from '../../../src/core/inputs/radio-group';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'inputs',
  order: 8,
  title: 'RadioGroup',
  tier: 'Tier 2',
  basePart: '@base-ui/react/radio-group, @base-ui/react/radio',
  exportPath: "import { RadioGroup, Radio } from 'design-kit/core/inputs/radio-group';",
  description: '설정 내 단일 방식 선택 (예: 테마 모드, 내보내기 형식).',
  render: (log) => (
    <RadioGroup defaultValue="md" onValueChange={(v) => log(`RadioGroup: ${v}`)}>
      <label className="dd-radio-row"><Radio value="md" /><span>Markdown (.md)</span></label>
      <label className="dd-radio-row"><Radio value="json" /><span>JSON (.json)</span></label>
      <label className="dd-radio-row"><Radio value="pdf" disabled /><span>PDF (준비 중)</span></label>
    </RadioGroup>
  ),
};

export default story;
