import { StyleSpec } from '../StyleSpec';
import type { Story } from '../story';

const story: Story = {
  id: 'quote-divider',
  group: 'prose',
  order: 43,
  title: 'Quote & Divider (인용 · 구분선)',
  description: '인용문(blockquote)은 Editorial 프리셋에서 기울임(italic)과 얇은 선으로 바뀝니다.',
  importPath: "import 'design-kit/prose.css';",
  render: ({ revision }) => (
    <div className="sb-stack">
      <StyleSpec
        label="blockquote — 인용문"
        selector="blockquote"
        prose
        revision={revision}
        tokens={['--dd-quote-border-width', '--dd-quote-style', '--dd-border', '--dd-muted', '--dd-space-4']}
        properties={['border-left-width', 'border-left-color', 'padding-left', 'font-style', 'color']}
      >
        <blockquote>
          <p>하나의 Prose 구조에 다른 디자인 킷을 갈아끼우면, 문서 인자의 인상 전체가 일관되게 바뀝니다.</p>
        </blockquote>
      </StyleSpec>

      <StyleSpec
        label="hr — 구분선"
        selector="hr"
        prose
        revision={revision}
        tokens={['--dd-border']}
        properties={['border-top-width', 'border-top-color', 'margin-top', 'margin-bottom']}
      >
        <hr />
      </StyleSpec>
    </div>
  ),
};

export default story;
