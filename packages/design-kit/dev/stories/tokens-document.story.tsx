import { useLayoutEffect, useState } from 'react';
import type { Story } from '../story';

const GROUPS = [
  {
    title: '문서 타이포그래피',
    tokens: [
      '--dd-text-size',
      '--dd-code-size',
      '--dd-line-height',
      '--dd-h1-size',
      '--dd-h2-size',
      '--dd-h3-size',
      '--dd-h4-size',
      '--dd-prose-gap',
      '--dd-quote-style',
    ],
  },
  {
    title: '콜아웃 5색',
    tokens: [
      '--dd-callout-note',
      '--dd-callout-tip',
      '--dd-callout-important',
      '--dd-callout-warning',
      '--dd-callout-caution',
    ],
  },
  {
    title: 'Marker 6종',
    tokens: [
      '--dd-marker-evidence',
      '--dd-marker-search',
      '--dd-marker-change',
      '--dd-marker-warning',
      '--dd-marker-highlight',
      '--dd-marker-note',
    ],
  },
  {
    title: '표 셀 7색',
    tokens: [
      '--dd-cell-gray',
      '--dd-cell-orange',
      '--dd-cell-yellow',
      '--dd-cell-green',
      '--dd-cell-blue',
      '--dd-cell-purple',
      '--dd-cell-red',
    ],
  },
  {
    title: '코드 · 신택스 6종 · 찾기 2종',
    tokens: [
      '--dd-code',
      '--dd-code-comment',
      '--dd-code-keyword',
      '--dd-code-string',
      '--dd-code-number',
      '--dd-code-title',
      '--dd-code-type',
      '--dd-find',
      '--dd-find-current',
    ],
  },
];

function DocumentTokenBoard({ revision }: { revision: number }) {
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
  id: 'document',
  group: 'tokens',
  order: 2,
  title: 'Document Tokens (문서 영역)',
  description: 'editor-markdown, renderer, agent-ui(스트리밍 Markdown)가 공유하는 문서 전용 시맨틱 토큰입니다.',
  importPath: "import 'design-kit/tokens/document.css';",
  render: ({ revision }) => <DocumentTokenBoard revision={revision} />,
};

export default story;
