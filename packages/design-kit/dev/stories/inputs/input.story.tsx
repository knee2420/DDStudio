import { Input } from '../../../src/core/inputs/input';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'inputs',
  order: 3,
  title: 'Input',
  tier: 'Tier 1',
  basePart: '@base-ui/react/input',
  exportPath: "import { Input } from 'design-kit/core/inputs/input';",
  description: '검색창, URL·제목 입력, 인라인 이름 변경, 설정 폼.',
  propsSpec: [
    { name: 'size', type: "'sm' | 'md' | 'lg'", defaultValue: "'md'", description: '입력창 높이' },
    { name: 'disabled', type: 'boolean', defaultValue: 'false', description: '비활성 상태' },
  ],
  render: (log) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '280px' }}>
      <Input size="sm" placeholder="작은 입력창 (sm)" onValueChange={(v) => log(`Input sm: ${v}`)} />
      <Input size="md" placeholder="기본 입력창 (md)" onValueChange={(v) => log(`Input md: ${v}`)} />
      <Input size="lg" placeholder="큰 입력창 (lg)" onValueChange={(v) => log(`Input lg: ${v}`)} />
      <Input disabled defaultValue="수정 불가 값" />
    </div>
  ),
};

export default story;
