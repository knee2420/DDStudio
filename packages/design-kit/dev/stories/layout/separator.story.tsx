import { Separator } from '../../../src/core/layout/separator';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'layout',
  order: 6,
  title: 'Separator',
  tier: 'Tier 1',
  basePart: '@base-ui/react/separator',
  exportPath: "import { Separator } from 'design-kit/core/layout/separator';",
  description: '가로/세로 영역 구분선.',
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '280px' }}>
      <div>상단 영역</div>
      <Separator orientation="horizontal" />
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', height: '24px' }}>
        <span>좌</span>
        <Separator orientation="vertical" />
        <span>우</span>
      </div>
    </div>
  ),
};

export default story;
