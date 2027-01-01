import { Textarea } from '../../../src/core/inputs/textarea';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'inputs',
  order: 15,
  title: 'Textarea',
  tier: 'Tier 1',
  basePart: 'textarea',
  exportPath: "import { Textarea } from 'design-kit/core/inputs/textarea';",
  description: '여러 줄 입력. 댓글, 설명, 지시.',
  propsSpec: [
    { name: 'variant', type: "'outline' | 'plain'", defaultValue: "'outline'", description: 'plain은 테두리가 있는 상자 안에 들어갈 때' },
    { name: 'size', type: "'sm' | 'md'", defaultValue: "'md'", description: '글자 크기' },
    { name: 'aria-invalid', type: 'boolean', description: '잘못 적었을 때의 테두리' },
  ],
  render: (log) => (
    <div style={{ display: 'grid', gap: '10px', width: '300px' }}>
      <Textarea rows={3} placeholder="무엇을 바꿀까요" onChange={(event) => log(`Textarea: ${event.target.value}`)} />
      <Textarea size="sm" rows={2} aria-invalid defaultValue="고쳐야 하는 값" />
      <Textarea variant="plain" rows={2} placeholder="상자 안의 입력" />
      <Textarea disabled defaultValue="수정 불가 값" />
    </div>
  ),
};

export default story;
