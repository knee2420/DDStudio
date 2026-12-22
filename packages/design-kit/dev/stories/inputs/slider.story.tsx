import { Slider } from '../../../src/core/inputs/slider';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'inputs',
  order: 10,
  title: 'Slider',
  tier: 'Tier 2',
  basePart: '@base-ui/react/slider',
  exportPath: "import { Slider } from 'design-kit/core/inputs/slider';",
  description: '연속 범위 수치 조절 (temperature, 배율 등).',
  render: (log) => (
    <div style={{ width: '260px' }}>
      <Slider.Root defaultValue={70} min={0} max={100} onValueChange={(v) => log(`Slider: ${v}`)}>
        <div className="dd-slider-header">
          <Slider.Label>배율 (%)</Slider.Label>
          <Slider.Value />
        </div>
        <Slider.Control>
          <Slider.Track>
            <Slider.Indicator />
            <Slider.Thumb aria-label="배율" />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
    </div>
  ),
};

export default story;
