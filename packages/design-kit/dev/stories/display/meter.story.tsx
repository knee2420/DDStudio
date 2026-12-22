import { Meter } from '../../../src/core/display/meter';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'display',
  order: 5,
  title: 'Meter',
  tier: 'Tier 2',
  basePart: '@base-ui/react/meter',
  exportPath: "import { Meter } from 'design-kit/core/display/meter';",
  description: '컨텍스트/사용량 한도 계기.',
  render: () => (
    <div style={{ width: '300px' }}>
      <Meter.Root value={72} min={0} max={100}>
        <div className="dd-progress-header">
          <Meter.Label>토큰 사용량</Meter.Label>
          <Meter.Value />
        </div>
        <Meter.Track>
          <Meter.Indicator />
        </Meter.Track>
      </Meter.Root>
    </div>
  ),
};

export default story;
