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
    { name: 'variant', type: "'outline' | 'plain'", defaultValue: "'outline'", description: 'plain은 글이 있던 자리에서 바로 고치는 칸' },
    { name: 'disabled', type: 'boolean', defaultValue: 'false', description: '비활성 상태' },
  ],
  render: (log) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '280px' }}>
      <Input size="sm" placeholder="작은 입력창 (sm)" onValueChange={(v) => log(`Input sm: ${v}`)} />
      <Input size="md" placeholder="기본 입력창 (md)" onValueChange={(v) => log(`Input md: ${v}`)} />
      <Input size="lg" placeholder="큰 입력창 (lg)" onValueChange={(v) => log(`Input lg: ${v}`)} />
      <Input variant="plain" aria-label="그 자리에서 고치기" defaultValue="테두리 없이 그 자리에서 고치기 (plain)" />
      <Input disabled defaultValue="수정 불가 값" />
    </div>
  ),
};

export default story;
