import { Badge, type BadgeTone } from '../../src/core/layout/badge';
import { StyleSpec } from '../StyleSpec';
import type { Story } from '../story';

const TONES: BadgeTone[] = ['neutral', 'accent', 'evidence', 'search', 'change', 'warning', 'highlight', 'note'];

const story: Story = {
  id: 'badge',
  group: 'core-layout',
  order: 33,
  title: 'Badge',
  description: '상태 배지와 마커 번호 배지 조각입니다.',
  importPath: "import { Badge } from 'design-kit/core/layout/badge';",
  render: ({ revision }) => (
    <div className="sb-stack">
      <StyleSpec
        label="Badge — Soft (8종)"
        selector=".dk-badge[data-tone='accent']"
        revision={revision}
        tokens={['--dd-accent', '--dd-marker-evidence', '--dd-marker-warning', '--dd-marker-change']}
        properties={['height', 'padding', 'border-radius', 'font-size', 'color', 'background-color']}
      >
        <div className="sb-row">
          {TONES.map((tone, index) => (
            <Badge key={tone} tone={tone} variant="soft">
              {index + 1} · {tone}
            </Badge>
          ))}
        </div>
      </StyleSpec>

      <StyleSpec
        label="Badge — Solid (번호 배지)"
        selector=".dk-badge[data-tone='evidence']"
        revision={revision}
        tokens={['--dd-on-color', '--dd-marker-evidence']}
        properties={['height', 'min-width', 'border-radius', 'color', 'background-color']}
      >
        <div className="sb-row">
          {TONES.map((tone, index) => (
            <Badge key={tone} tone={tone} variant="solid">
              {index + 1}
            </Badge>
          ))}
        </div>
      </StyleSpec>
    </div>
  ),
};

export default story;
