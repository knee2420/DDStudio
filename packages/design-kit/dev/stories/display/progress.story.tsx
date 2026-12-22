import { Progress } from '../../../src/core/display/progress';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'display',
  order: 4,
  title: 'Progress',
  tier: 'Tier 2',
  basePart: '@base-ui/react/progress',
  exportPath: "import { Progress } from 'design-kit/core/display/progress';",
  description: '파일 파싱·업데이트 진행률 표시.',
  render: () => (
    <div style={{ width: '300px' }}>
      <Progress.Root value={64}>
        <div className="dd-progress-header">
          <Progress.Label>인덱싱 진행 중</Progress.Label>
          <Progress.Value />
        </div>
        <Progress.Track>
          <Progress.Indicator />
        </Progress.Track>
      </Progress.Root>
    </div>
  ),
};

export default story;
