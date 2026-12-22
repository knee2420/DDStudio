import { Switch } from '../../../src/core/inputs/switch';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'inputs',
  order: 7,
  title: 'Switch',
  tier: 'Tier 1',
  basePart: '@base-ui/react/switch',
  exportPath: "import { Switch } from 'design-kit/core/inputs/switch';",
  description: '설정 화면 On/Off 토글 스위치.',
  render: (log) => (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
      <Switch defaultChecked onCheckedChange={(c) => log(`Switch: ${c}`)} />
      <span>제안 모드 활성화</span>
    </label>
  ),
};

export default story;
