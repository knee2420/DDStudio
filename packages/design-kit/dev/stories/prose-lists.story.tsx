import { StyleSpec } from '../StyleSpec';
import type { Story } from '../story';

const story: Story = {
  id: 'lists',
  group: 'prose',
  order: 42,
  title: 'Lists (목록 · 할 일)',
  description: '글머리 목록(ul), 번호 목록(ol), 체크리스트(taskList 미완료/완료)의 들여쓰기·간격·완료 스타일입니다.',
  importPath: "import 'design-kit/prose.css';",
  render: ({ revision }) => (
    <div className="sb-stack">
      <StyleSpec
        label="ul — 글머리 목록 (중첩 포함)"
        selector="ul"
        prose
        revision={revision}
        tokens={['--dd-text-size', '--dd-line-height']}
        properties={['padding-inline-start', 'margin-top', 'font-size', 'line-height']}
      >
        <ul>
          <li>첫 번째 항목</li>
          <li>
            두 번째 항목
            <ul>
              <li>중첩된 하위 항목</li>
            </ul>
          </li>
        </ul>
      </StyleSpec>

      <StyleSpec
        label="ol — 번호 목록"
        selector="ol"
        prose
        revision={revision}
        tokens={['--dd-text-size', '--dd-line-height']}
        properties={['padding-inline-start', 'font-size', 'line-height']}
      >
        <ol>
          <li>토큰 정의 확인</li>
          <li>프리셋 적용 비교</li>
          <li>컴포넌트 연결</li>
        </ol>
      </StyleSpec>

      <StyleSpec
        label="ul[data-type='taskList'] — 완료 항목 스타일"
        selector="li[data-checked='true'] p"
        prose
        revision={revision}
        tokens={['--dd-muted', '--dd-space-2']}
        properties={['color', 'text-decoration-line']}
      >
        <ul data-type="taskList">
          <li data-checked="false">
            <label>
              <input type="checkbox" readOnly checked={false} />
            </label>
            <div>
              <p>진행 중인 할 일 항목</p>
            </div>
          </li>
          <li data-checked="true">
            <label>
              <input type="checkbox" readOnly checked />
            </label>
            <div>
              <p>완료된 할 일 항목 (흐림 + 취소선)</p>
            </div>
          </li>
        </ul>
      </StyleSpec>
    </div>
  ),
};

export default story;
