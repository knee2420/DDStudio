import { PreviewCard } from '../../../src/core/overlays/preview-card';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'overlays',
  order: 5,
  title: 'PreviewCard',
  tier: 'Tier 2',
  basePart: '@base-ui/react/preview-card',
  exportPath: "import { PreviewCard } from 'design-kit/core/overlays/preview-card';",
  description: '메뉴 항목 설명 또는 참조 링크 호버 미리보기.',
  render: () => (
    <PreviewCard.Root>
      <PreviewCard.Trigger
        href="#/tokens/tokens"
        style={{ color: 'var(--dd-accent)', textDecoration: 'underline', cursor: 'pointer' }}
      >
        design-kit 베이스 토큰 명세
      </PreviewCard.Trigger>
      <PreviewCard.Portal>
        <PreviewCard.Positioner>
          <PreviewCard.Popup>
            <strong>Base Tokens</strong>
            <p style={{ margin: '6px 0 0', color: 'var(--dd-muted)' }}>
              Light/Dark 테마 및 Compact 밀도를 지원하는 앱 공용 디자인 토큰 집합입니다.
            </p>
          </PreviewCard.Popup>
        </PreviewCard.Positioner>
      </PreviewCard.Portal>
    </PreviewCard.Root>
  ),
};

export default story;
