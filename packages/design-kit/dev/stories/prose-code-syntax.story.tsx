import { StyleSpec } from '../StyleSpec';
import type { Story } from '../story';

const SYNTAX = [
  ['hljs-comment', '--dd-code-comment', '// 주석 comment'],
  ['hljs-keyword', '--dd-code-keyword', 'export const'],
  ['hljs-string', '--dd-code-string', "'문자열 리터럴'"],
  ['hljs-number', '--dd-code-number', '42'],
  ['hljs-title', '--dd-code-title', 'createEditor'],
  ['hljs-type', '--dd-code-type', 'DocumentTarget'],
] as const;

const story: Story = {
  id: 'code-syntax',
  group: 'prose',
  order: 44,
  title: 'Code & Syntax (코드 블록 · 강조 6종)',
  description: '코드 블록(pre)과 highlight.js/lowlight 신택스 토큰 6종의 라이트·다크 적용 스펙입니다.',
  importPath: "import 'design-kit/prose.css';",
  render: ({ revision }) => (
    <div className="sb-stack">
      <StyleSpec
        label="pre — 코드 블록 표면"
        selector="pre"
        prose
        revision={revision}
        tokens={['--dd-panel', '--dd-border', '--dd-font-code', '--dd-code-size', '--dd-radius']}
        properties={['font-family', 'font-size', 'line-height', 'padding', 'border-radius', 'background-color']}
      >
        <pre>
          <code>
            <span className="hljs-comment">{'// 코드 블록 예시'}</span>
            {'\n'}
            <span className="hljs-keyword">export function</span> <span className="hljs-title">greet</span>(name:{' '}
            <span className="hljs-type">string</span>) {'{\n  '}
            <span className="hljs-keyword">const</span> count = <span className="hljs-number">3</span>;{'\n  '}
            <span className="hljs-keyword">return</span> <span className="hljs-string">{'`Hello, ${name}`'}</span>;
            {'\n}'}
          </code>
        </pre>
      </StyleSpec>

      {SYNTAX.map(([cls, token, sample]) => (
        <StyleSpec
          key={cls}
          label={`.${cls}`}
          selector={`.${cls}`}
          prose
          revision={revision}
          tokens={[token]}
          properties={['color']}
        >
          <pre>
            <code>
              <span className={cls}>{sample}</span>
            </code>
          </pre>
        </StyleSpec>
      ))}
    </div>
  ),
};

export default story;
