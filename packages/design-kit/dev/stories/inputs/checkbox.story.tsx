import { Checkbox, CheckboxGroup } from '../../../src/core/inputs/checkbox';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'inputs',
  order: 6,
  title: 'Checkbox / CheckboxGroup',
  tier: 'Tier 1',
  basePart: '@base-ui/react/checkbox, @base-ui/react/checkbox-group',
  exportPath: "import { Checkbox, CheckboxGroup } from 'design-kit/core/inputs/checkbox';",
  description: '단일 체크, indeterminate 상태 및 다중 옵션 그룹.',
  render: (log) => (
    <div style={{ display: 'flex', gap: '24px' }}>
      <label className="dd-checkbox-row">
        <Checkbox defaultChecked onCheckedChange={(c) => log(`Checkbox single: ${c}`)} />
        <span>자동 저장 사용</span>
      </label>
      <label className="dd-checkbox-row">
        <Checkbox indeterminate />
        <span>부분 선택됨</span>
      </label>
      <CheckboxGroup defaultValue={['lint']} onValueChange={(v) => log(`CheckboxGroup: ${JSON.stringify(v)}`)}>
        <label className="dd-checkbox-row"><Checkbox value="lint" /><span>Lint 검사</span></label>
        <label className="dd-checkbox-row"><Checkbox value="typecheck" /><span>Typecheck</span></label>
      </CheckboxGroup>
    </div>
  ),
};

export default story;
