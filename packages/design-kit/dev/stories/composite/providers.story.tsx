import { CSPProvider, DirectionProvider } from '../../../src/core/composite/providers';
import { Badge } from '../../../src/core/display/badge';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'composite',
  order: 4,
  title: 'Providers & Utilities',
  tier: 'Tier 2',
  basePart: '@base-ui/react/csp-provider, direction-provider, merge-props, use-render',
  exportPath: "import { CSPProvider, DirectionProvider } from 'design-kit/core/composite/providers';",
  description: 'Electron CSP 대응(CSPProvider), RTL 방향(DirectionProvider), 합성 유틸(mergeProps, useRender).',
  render: () => (
    <CSPProvider disableStyleElements>
      <DirectionProvider direction="ltr">
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <Badge variant="info">CSPProvider 활성</Badge>
          <Badge variant="outline">Direction: LTR</Badge>
        </div>
      </DirectionProvider>
    </CSPProvider>
  ),
};

export default story;
