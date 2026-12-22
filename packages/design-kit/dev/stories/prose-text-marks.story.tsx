import { StyleSpec } from '../StyleSpec';
import type { Story } from '../story';

const story: Story = {
  id: 'text-marks',
  group: 'prose',
  order: 41,
  title: 'Text & Marks (문단 · 서식 · 제안)',
  description: '본문 문단(p)과 인라인 마크(bold, italic, underline, strike, inline code, link, ins/del)의 개별 적용 스타일입니다.',
  importPath: "import 'design-kit/prose.css';",
  render: ({ revision }) => (
    <div className="sb-stack">
      <StyleSpec
        label="p — 기본 문단"
        selector="p"
        prose
        revision={revision}
        tokens={['--dd-prose-font', '--dd-text-size', '--dd-line-height', '--dd-text']}
        properties={['font-family', 'font-size', 'line-height', 'color']}
      >
        <p>
          본문 문단은 <strong>굵게(strong)</strong>, <em>기울임(em)</em>, <u>밑줄(u)</u>, <s>취소선(s)</s>을 포함합니다.
        </p>
      </StyleSpec>

      <StyleSpec
        label="code — 인라인 코드"
        selector="code"
        prose
        revision={revision}
        tokens={['--dd-font-code', '--dd-code', '--dd-radius-sm']}
        properties={['font-family', 'font-size', 'padding', 'border-radius', 'background-color']}
      >
        <p>
          문장 속 <code>editor.commands.replaceMarkdown()</code> 처럼 표시됩니다.
        </p>
      </StyleSpec>

      <StyleSpec
        label="a — 링크"
        selector="a"
        prose
        revision={revision}
        tokens={['--dd-accent']}
        properties={['color', 'text-decoration-line', 'text-underline-offset']}
      >
        <p>
          외부 링크와 위키링크는 <a href="#/prose/text-marks">강조색 링크</a>로 보입니다.
        </p>
      </StyleSpec>

      <StyleSpec
        label="ins — 추가 제안 ({++...++})"
        selector="ins"
        prose
        revision={revision}
        tokens={['--dd-insert', '--dd-insert-soft']}
        properties={['color', 'background-color', 'text-decoration-line']}
      >
        <p>
          에이전트가 <ins>새로 추가 제안한 문구</ins>는 초록 계열 토큰으로 구분됩니다.
        </p>
      </StyleSpec>

      <StyleSpec
        label="del — 삭제 제안 ({--...--})"
        selector="del"
        prose
        revision={revision}
        tokens={['--dd-delete', '--dd-delete-soft']}
        properties={['color', 'background-color', 'text-decoration-line']}
      >
        <p>
          삭제 제안된 <del>기존 문구</del>는 붉은 계열 토큰과 취소선으로 표시됩니다.
        </p>
      </StyleSpec>
    </div>
  ),
};

export default story;
