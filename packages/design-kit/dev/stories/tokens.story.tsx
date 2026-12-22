import { Badge } from '../../src/core/display/badge';
import { BASE_TOKENS } from '../../src/tokens';
import type { StoryMeta } from '../story';

const SURFACE_SWATCHES = [
  { name: '--dd-bg', label: 'bg' },
  { name: '--dd-panel', label: 'panel' },
  { name: '--dd-elevated', label: 'elevated' },
  { name: '--dd-subtle', label: 'subtle' },
  { name: '--dd-border', label: 'border' },
  { name: '--dd-hover', label: 'hover' },
  { name: '--dd-accent', label: 'accent' },
  { name: '--dd-accent-soft', label: 'accent-soft' },
  { name: '--dd-info', label: 'info' },
  { name: '--dd-success', label: 'success' },
  { name: '--dd-warning', label: 'warning' },
  { name: '--dd-danger', label: 'danger' },
];

const story: StoryMeta = {
  group: 'tokens',
  order: 1,
  title: 'Base Tokens',
  tier: 'Tier 1',
  basePart: 'design-kit/tokens (CSS Custom Properties)',
  exportPath: "import 'design-kit/tokens/base.css';",
  description: '앱 공용 UI 표면·상태·반경·층위·밀도·타이포 토큰입니다. 문서 prose 및 에디터 블록 토큰은 포함하지 않습니다.',
  tuningNotes: [
    'Light(:root) / Dark([data-theme="dark"], .dark) 쌍을 상단 툴바에서 즉시 전환해 대비를 확인합니다.',
    '밀도 전환([data-density="compact"]) 시 --dd-control-height-* 와 --dd-space-* 가 함께 축소됩니다.',
  ],
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '10px' }}>
        {SURFACE_SWATCHES.map((s) => (
          <div
            key={s.name}
            style={{
              padding: '10px',
              borderRadius: 'var(--dd-radius-md)',
              border: '1px solid var(--dd-border)',
              background: 'var(--dd-panel)',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            <div
              style={{
                height: '32px',
                borderRadius: 'var(--dd-radius-sm)',
                border: '1px solid var(--dd-border)',
                background: `var(${s.name})`,
              }}
            />
            <span style={{ fontSize: 'var(--dd-ui-size-xs)', fontFamily: 'var(--dd-mono-font)' }}>{s.name}</span>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        <Badge variant="accent">등록 토큰 {BASE_TOKENS.length}개</Badge>
        <Badge variant="success">Prose 비포함</Badge>
        <Badge variant="outline">Light / Dark</Badge>
        <Badge variant="outline">Compact Density</Badge>
      </div>
    </div>
  ),
};

export default story;
