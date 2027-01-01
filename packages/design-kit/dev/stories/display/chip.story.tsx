import { Chip } from '../../../src/core/display/chip';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'display',
  order: 8,
  title: 'Chip',
  tier: 'Tier 1',
  basePart: 'span',
  exportPath: "import { Chip } from 'design-kit/core/display/chip';",
  description: '붙여 둔 자료, 고른 것 하나. 상태를 알리는 표시는 Badge를 쓴다.',
  propsSpec: [
    { name: 'onRemove', type: '() => void', description: '주면 빼는 단추가 생긴다' },
    { name: 'removeLabel', type: 'string', defaultValue: "'빼기'", description: '빼는 단추의 이름' },
  ],
  render: (log) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', width: '240px' }}>
      <Chip>보고서.md</Chip>
      <Chip removeLabel="회의록.md 빼기" onRemove={() => log('회의록.md 빼기')}><span>회의록.md</span></Chip>
      <Chip onRemove={() => log('긴 이름 빼기')}><span>아주 길어서 한 줄에 다 들어가지 않는 자료의 이름.pdf</span></Chip>
    </div>
  ),
};

export default story;
