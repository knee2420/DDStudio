import { StyleSpec } from '../StyleSpec';
import type { Story } from '../story';

const PROPS = ['font-family', 'font-size', 'font-weight', 'line-height', 'margin-top', 'color'];

const story: Story = {
  id: 'headings',
  group: 'prose',
  order: 40,
  title: 'Headings (h1 · h2 · h3 · h4)',
  description: '제목 단계별 크기·서체·행간 스펙입니다. Default / Editorial / Compact 프리셋을 바꿔 비교해 보세요.',
  importPath: "import 'design-kit/prose.css';",
  render: ({ revision }) => (
    <div className="sb-stack">
      <StyleSpec label="h1 — 문서 대제목" selector="h1" prose revision={revision} tokens={['--dd-heading-font', '--dd-h1-size', '--dd-text']} properties={PROPS}>
        <h1>제목 1 · 문서 아키텍처 개요</h1>
      </StyleSpec>
      <StyleSpec label="h2 — 섹션 제목" selector="h2" prose revision={revision} tokens={['--dd-heading-font', '--dd-h2-size', '--dd-text']} properties={PROPS}>
        <h2>제목 2 · 핵심 설계 원칙</h2>
      </StyleSpec>
      <StyleSpec label="h3 — 하위 제목" selector="h3" prose revision={revision} tokens={['--dd-heading-font', '--dd-h3-size', '--dd-text']} properties={PROPS}>
        <h3>제목 3 · 세부 모듈 경계</h3>
      </StyleSpec>
      <StyleSpec label="h4 — 소제목" selector="h4" prose revision={revision} tokens={['--dd-heading-font', '--dd-h4-size', '--dd-text']} properties={PROPS}>
        <h4>제목 4 · 예외 처리 규칙</h4>
      </StyleSpec>
    </div>
  ),
};

export default story;
