import { Button } from '../../../src/core/inputs/button';
import { Card } from '../../../src/core/layout/card';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'layout',
  order: 7,
  title: 'Card',
  tier: 'Tier 1',
  basePart: 'shadcn 패턴 (순수 구조 + Base 토큰)',
  exportPath: "import { Card } from 'design-kit/core/layout/card';",
  description: '패널, 템플릿 카드, 작업 카드 (outlined / panel / floating).',
  propsSpec: [
    { name: 'variant', type: "'outlined' | 'panel' | 'floating'", defaultValue: "'outlined'", description: '표면 계층 및 그림자 스타일' },
  ],
  extensionsSpec: [
    {
      feature: 'Outlined / Panel / Floating 표면',
      status: '기본 포함',
      provider: 'cardVariants (cva)',
      description: '--dd-bg / --dd-panel / --dd-elevated + --dd-shadow 계층 변형',
    },
    {
      feature: '선택 가능 / 클릭형 카드',
      status: '확장 가능',
      provider: 'data-selected + focus-visible ring',
      description: '템플릿·프로필 선택용 interactive props 및 키보드 포커스 상태 추가 가능',
    },
    {
      feature: '헤더 우측 액션 · 접이식 본문',
      status: '조합 가능',
      provider: 'Button / Menu / Collapsible',
      description: 'Card.Header 액션 슬롯 또는 Card.Content와 Collapsible 조합으로 상세 영역 접기 지원',
    },
  ],
  render: (log) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', width: '100%' }}>
      {(['outlined', 'panel', 'floating'] as const).map((variant) => (
        <Card key={variant} variant={variant}>
          <Card.Header>
            <Card.Title>Card ({variant})</Card.Title>
            <Card.Description>범용 UI 표면 변형 예시</Card.Description>
          </Card.Header>
          <Card.Content>앱 전반에서 패널·설정·카드로 재사용합니다.</Card.Content>
          <Card.Footer>
            <Button size="sm" onClick={() => log(`Card action: ${variant}`)}>실행</Button>
          </Card.Footer>
        </Card>
      ))}
    </div>
  ),
};

export default story;
