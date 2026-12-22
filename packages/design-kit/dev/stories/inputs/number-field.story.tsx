import { NumberField } from '../../../src/core/inputs/number-field';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'inputs',
  order: 9,
  title: 'NumberField',
  tier: 'Tier 2',
  basePart: '@base-ui/react/number-field',
  exportPath: "import { NumberField } from 'design-kit/core/inputs/number-field';",
  description: '글자 크기·배율·파라미터 수치 조절.',
  render: (log) => (
    <NumberField.Root defaultValue={14} min={8} max={48} onValueChange={(v) => log(`NumberField: ${v}`)}>
      <NumberField.ScrubArea>글자 크기 (px)</NumberField.ScrubArea>
      <NumberField.Group>
        <NumberField.Decrement aria-label="줄이기" />
        <NumberField.Input />
        <NumberField.Increment aria-label="늘리기" />
      </NumberField.Group>
    </NumberField.Root>
  ),
};

export default story;
