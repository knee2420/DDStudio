import { Plus, Trash2 } from 'lucide-react';
import { Button } from '../../../src/core/inputs/button';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'inputs',
  order: 1,
  title: 'Button',
  tier: 'Tier 1',
  basePart: '@base-ui/react/button',
  exportPath: "import { Button } from 'design-kit/core/inputs/button';",
  description: '전 화면 공용 버튼 (primary, subtle, outline, ghost, danger, icon).',
  tuningNotes: [
    'render prop 으로 링크나 트리거 부품과 안전하게 합성할 수 있습니다.',
    '[data-disabled] 상태로 비활성 시 포커스·포인터가 일관되게 제어됩니다.',
  ],
  propsSpec: [
    { name: 'variant', type: "'primary' | 'subtle' | 'outline' | 'ghost' | 'danger'", defaultValue: "'subtle'", description: '버튼 시각 계층' },
    { name: 'size', type: "'xs' | 'sm' | 'md' | 'lg' | 'icon'", defaultValue: "'md'", description: '높이 및 여백 밀도' },
    { name: 'disabled', type: 'boolean', defaultValue: 'false', description: '비활성 상태' },
  ],
  render: (log) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
        <Button variant="primary" onClick={() => log('Button primary clicked')}>저장하기</Button>
        <Button variant="subtle" onClick={() => log('Button subtle clicked')}>보조 작업</Button>
        <Button variant="outline" onClick={() => log('Button outline clicked')}>취소</Button>
        <Button variant="ghost" onClick={() => log('Button ghost clicked')}>더보기</Button>
        <Button variant="danger" onClick={() => log('Button danger clicked')}>
          <Trash2 size={14} /> 삭제
        </Button>
        <Button variant="outline" size="icon" aria-label="새 항목 추가" onClick={() => log('Icon button clicked')}>
          <Plus size={14} />
        </Button>
        <Button variant="primary" disabled>비활성</Button>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
        <Button size="xs">XS</Button>
        <Button size="sm">SM</Button>
        <Button size="md">MD</Button>
        <Button size="lg">LG</Button>
      </div>
    </div>
  ),
};

export default story;
