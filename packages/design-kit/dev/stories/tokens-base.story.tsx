import { useLayoutEffect, useState } from 'react';
import type { Story } from '../story';

const GROUPS = [
  {
    title: '바탕 · 글자 · 강조',
    tokens: [
      '--dd-background',
      '--dd-panel',
      '--dd-text',
      '--dd-muted',
      '--dd-border',
      '--dd-hover',
      '--dd-accent',
      '--dd-accent-soft',
      '--dd-on-color',
    ],
  },
  {
    title: '전 앱 상태색',
    tokens: ['--dd-insert', '--dd-insert-soft', '--dd-delete', '--dd-delete-soft'],
  },
  {
    title: '크기 · 간격 · 모서리',
    tokens: [
      '--dd-ui-size',
      '--dd-ui-size-small',
      '--dd-control-height',
      '--dd-control-height-sm',
      '--dd-radius-sm',
      '--dd-radius',
      '--dd-radius-lg',
      '--dd-space-1',
      '--dd-space-2',
      '--dd-space-3',
      '--dd-space-4',
    ],
  },
];

function TokenBoard({ revision }: { revision: number }) {
  const [values, setValues] = useState<Record<string, string>>({});

  useLayoutEffect(() => {
    const style = window.getComputedStyle(document.documentElement);
    const next: Record<string, string> = {};
    for (const group of GROUPS) {
      for (const name of group.tokens) {
        next[name] = style.getPropertyValue(name).trim();
      }
    }
    setValues(next);
  }, [revision]);

  return (
    <div className="sb-stack">
      {GROUPS.map((group) => (
        <section key={group.title} className="sb-section">
          <h2 className="sb-section-title">{group.title}</h2>
          <div className="sb-swatch-grid">
            {group.tokens.map((name) => {
              const val = values[name] ?? '';
              const isColor = /^(#|rgb|hsl|color)/i.test(val);
              return (
                <div key={name} className="sb-swatch-item">
                  <span
                    className="sb-swatch-chip"
                    style={isColor ? { background: `var(${name})` } : { background: 'var(--dd-background)' }}
                  />
                  <div className="sb-swatch-meta">
                    <span className="sb-swatch-name">{name}</span>
                    <span className="sb-swatch-val">{val}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

const story: Story = {
  id: 'base',
  group: 'tokens',
  order: 1,
  title: 'Base Tokens (전 앱 공통)',
  description: 'workbench, file-explorer, agent-ui, editor 모든 화면이 공통으로 쓰는 바탕·크기·간격 토큰입니다.',
  importPath: "import 'design-kit/tokens/base.css';",
  render: ({ revision }) => <TokenBoard revision={revision} />,
};

export default story;
