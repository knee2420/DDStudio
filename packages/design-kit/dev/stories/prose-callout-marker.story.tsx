import { StyleSpec } from '../StyleSpec';
import type { Story } from '../story';

const CALLOUTS = ['note', 'tip', 'important', 'warning', 'caution'] as const;
const MARKERS = ['evidence', 'search', 'change', 'warning', 'highlight', 'note'] as const;

const story: Story = {
  id: 'callout-marker',
  group: 'prose',
  order: 46,
  title: 'Callout · Marker · Footnote',
  description: '문서 검토·강조에 쓰이는 콜아웃 5색, 비파괴 인라인 마커 6종, 각주(footnote)의 개별 적용 스타일입니다.',
  importPath: "import 'design-kit/prose.css';",
  render: ({ revision }) => (
    <div className="sb-stack">
      {CALLOUTS.map((tone) => (
        <StyleSpec
          key={tone}
          label={`.dd-callout[data-callout='${tone}']`}
          selector=".dd-callout"
          prose
          revision={revision}
          tokens={[`--dd-callout-${tone}`, '--dd-radius-sm']}
          properties={['border-left-color', 'border-left-width', 'background-color', 'padding', 'border-radius']}
        >
          <div className="dd-callout" data-callout={tone}>
            <strong>{tone.toUpperCase()}</strong> — 콜아웃 본문 예시입니다.
          </div>
        </StyleSpec>
      ))}

      <StyleSpec
        label=".dd-marker — 인라인 마커 6종"
        selector=".dd-marker[data-marker='evidence']"
        prose
        revision={revision}
        tokens={MARKERS.map((kind) => `--dd-marker-${kind}`)}
        properties={['background-color', 'box-shadow', 'border-radius', 'padding']}
      >
        <p>
          {MARKERS.map((kind, index) => (
            <span key={kind}>
              {index > 0 && ' · '}
              <span className="dd-marker" data-marker={kind}>
                {kind} 강조
              </span>
            </span>
          ))}
        </p>
      </StyleSpec>

      <StyleSpec
        label=".dd-footnote — 각주 번호 · 본문"
        selector=".dd-footnote"
        prose
        revision={revision}
        tokens={['--dd-accent', '--dd-muted']}
        properties={['color', 'font-size']}
      >
        <div>
          <p>
            문장 끝에 각주 번호가 붙습니다<span className="dd-footnote-reference">1</span>.
          </p>
          <p className="dd-footnote">1. 각주 설명은 문서 하단에 흐린 글자로 표시됩니다.</p>
        </div>
      </StyleSpec>
    </div>
  ),
};

export default story;
