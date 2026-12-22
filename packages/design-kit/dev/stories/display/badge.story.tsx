import { Badge } from '../../../src/core/display/badge';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'display',
  order: 1,
  title: 'Badge',
  tier: 'Tier 1',
  basePart: 'shadcn 패턴 (순수 구조 + Base 토큰)',
  exportPath: "import { Badge } from 'design-kit/core/display/badge';",
  description: '상태(New, Beta, Error), 카운트, 등급 표시 배지.',
  propsSpec: [
    { name: 'variant', type: "'neutral' | 'accent' | 'info' | 'success' | 'warning' | 'danger' | 'outline'", defaultValue: "'neutral'", description: '의미별 색상 쌍' },
  ],
  extensionsSpec: [
    {
      feature: '7종 상태 팔레트',
      status: '기본 포함',
      provider: 'badgeVariants (cva) + --dd-*-soft 토큰',
      description: 'Light/Dark 대비가 맞춰진 soft 배경 + 전경색 짝 제공',
    },
    {
      feature: '상태 점(Dot) · 닫기(Remove) 태그 칩',
      status: '확장 가능',
      provider: 'statusDot / onRemove 슬롯',
      description: '연결 상태 표시 점이나 필터 태그 제거용 X 버튼 변형 추가 가능',
    },
    {
      feature: '카운트 최대값 클램프 (99+)',
      status: '확장 가능',
      provider: 'numeric count formatter',
      description: '알림/미확인 카운트 숫자 축약 표시용 소형 pill 변형',
    },
  ],
  render: () => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
      <Badge variant="neutral">Neutral</Badge>
      <Badge variant="accent">Accent</Badge>
      <Badge variant="info">Info</Badge>
      <Badge variant="success">Success</Badge>
      <Badge variant="warning">Warning</Badge>
      <Badge variant="danger">Danger</Badge>
      <Badge variant="outline">Outline</Badge>
    </div>
  ),
};

export default story;
