import { Skeleton } from '../../../src/core/display/skeleton';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'display',
  order: 6,
  title: 'Skeleton',
  tier: 'Tier 2',
  basePart: '순수 UI 프리미티브',
  exportPath: "import { Skeleton } from 'design-kit/core/display/skeleton';",
  description: '비동기 로딩 자리표시자.',
  extensionsSpec: [
    {
      feature: '기본 펄스 애니메이션 블록',
      status: '기본 포함',
      provider: 'dd-skeleton + --dd-subtle',
      description: '임의 크기 style/className으로 텍스트·블록 자리표시자 구성',
    },
    {
      feature: '형태 프리셋 (text / circle / card)',
      status: '확장 가능',
      provider: 'cva shape variants',
      description: '아바타 원형·문단 다중 라인 프리셋 변형 추가 가능',
    },
    {
      feature: '로딩 깜빡임 방지 지연 마운트 · 모션 축소',
      status: '확장 가능',
      provider: 'delayMs + prefers-reduced-motion',
      description: '150ms 미만 빠른 응답에서 깜빡임 억제 및 OS 모션 축소 설정 존중',
    },
  ],
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '260px' }}>
      <Skeleton style={{ height: '18px', width: '60%' }} />
      <Skeleton style={{ height: '14px', width: '100%' }} />
      <Skeleton style={{ height: '14px', width: '85%' }} />
    </div>
  ),
};

export default story;
