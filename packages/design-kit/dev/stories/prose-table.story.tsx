import { StyleSpec } from '../StyleSpec';
import type { Story } from '../story';

const CELL_COLORS = ['gray', 'orange', 'yellow', 'green', 'blue', 'purple', 'red'] as const;

const story: Story = {
  id: 'table',
  group: 'prose',
  order: 45,
  title: 'Table (표 · 셀 색 7종)',
  description: '헤더(th), 일반 셀(td), 그리고 Markdown data-color로 저장되는 시맨틱 셀 배경색 7종 스펙입니다.',
  importPath: "import 'design-kit/prose.css';",
  render: ({ revision }) => (
    <div className="sb-stack">
      <StyleSpec
        label="table > th — 헤더 셀"
        selector="th"
        prose
        revision={revision}
        tokens={['--dd-panel', '--dd-border']}
        properties={['background-color', 'border-color', 'padding', 'text-align']}
      >
        <table>
          <thead>
            <tr>
              <th>이름</th>
              <th>역할</th>
              <th>상태</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>tokens/base.css</td>
              <td>전 앱 공통 토큰</td>
              <td data-color="green">완료</td>
            </tr>
            <tr>
              <td>tokens/document.css</td>
              <td>문서 전용 시맨틱</td>
              <td data-color="blue">적용 중</td>
            </tr>
          </tbody>
        </table>
      </StyleSpec>

      <StyleSpec
        label="td[data-color] — 시맨틱 셀 색 7종"
        selector="td[data-color='yellow']"
        prose
        revision={revision}
        tokens={CELL_COLORS.map((name) => `--dd-cell-${name}`)}
        properties={['background-color', 'border-color', 'padding']}
      >
        <table>
          <tbody>
            <tr>
              {CELL_COLORS.map((name) => (
                <td key={name} data-color={name}>
                  {name}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </StyleSpec>
    </div>
  ),
};

export default story;
