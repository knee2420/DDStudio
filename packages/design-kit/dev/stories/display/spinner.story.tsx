import { Spinner } from '../../../src/core/display/spinner';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'display',
  order: 7,
  title: 'Spinner',
  tier: 'Tier 2',
  basePart: 'lucide-react Loader2 + 순수 UI 프리미티브',
  exportPath: "import { Spinner } from 'design-kit/core/display/spinner';",
  description: '비동기 로딩 및 AI 응답 대기 표시.',
  propsSpec: [
    { name: 'size', type: "'sm' | 'md' | 'lg'", defaultValue: "'md'", description: '아이콘 크기 (14/18/24px)' },
    { name: 'label', type: 'string', defaultValue: "'불러오는 중'", description: '스크린리더 aria-label' },
  ],
  extensionsSpec: [
    {
      feature: '3단계 크기 · status ARIA 역할',
      status: '기본 포함',
      provider: 'lucide-react Loader2 + role="status"',
      description: 'Light/Dark 대응(--dd-muted) 회전 스피너',
    },
    {
      feature: '버튼 내 폭 유지 로딩 상태',
      status: '조합 가능',
      provider: 'Button + Spinner',
      description: '비동기 submit 시 버튼 레이아웃 흔들림 없이 대기 상태 표시',
    },
    {
      feature: '지연 표시 · 텍스트 동반 오버레이',
      status: '확장 가능',
      provider: 'delayMs / inline label slot',
      description: '긴 작업 시 진행 문구와 함께 노출 및 짧은 작업 깜빡임 방지',
    },
  ],
  render: () => (
    <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
      <Spinner size="sm" />
      <Spinner size="md" />
      <Spinner size="lg" />
    </div>
  ),
};

export default story;
