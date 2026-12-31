import type { BookPage } from 'dev-book';
import type { ReactNode } from 'react';
import '../dev.css';

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <table className="db-spec-table oc-table">
      <thead>
        <tr>{head.map((text) => <th key={text}>{text}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}
      </tbody>
    </table>
  );
}

const Overview = () => (
  <>
    <section className="oc-section">
      <h3>고치는 곳이 겹칠 때</h3>
      <Table
        head={['상황', '하는 일']}
        rows={[
          ['겹치지 않음', '함께 돈다'],
          ['같은 폴더나 같은 파일을 고침', '사본에서 함께 고치고, 합칠 때 겹친 곳을 본다'],
          ['한쪽이 폴더째 옮기거나 지움', '차례로 돈다. 먼저 기다린 쪽이 먼저다'],
          ['합칠 때 겹침', '어떻게 할지 묻는다. 묻는 곳이 없으면 새 모습에서 한 번 다시 한다'],
          ['맡지 않은 곳을 고침', '하나도 합치지 않고 실패로 남긴다'],
        ]}
      />
      <p>
        <a href="#/console">오케스트레이션 콘솔</a>에서 직접 해 볼 수 있습니다.
      </p>
    </section>
    <section className="oc-section">
      <h3>맡는 것과 맡지 않는 것</h3>
      <Table
        head={['역할', '맡는 곳']}
        rows={[
          ['차례, 조건, 겹침, 합치는 차례, 전체 한도, 그만두기, 이어 하기', <strong>orchestration</strong>],
          ['에이전트 하나를 돌리고 모델을 바꿔 다시 부르기', 'agent-runtime. run으로 받는다'],
          ['오래 걸리는 도구를 다시 하고 저장하기', 'background-tasks'],
          ['달라진 것을 견주고 합치기', 'version-control. 앱이 workspaces로 이어 준다'],
          ['문서 사본, 옮긴 파일의 링크, 승인 화면', '앱. 아직 잇지 않음'],
        ]}
      />
    </section>
  </>
);

export default {
  group: '안내',
  order: 1,
  title: '하는 일과 규칙',
  badge: '안내',
  exportPath: 'orchestration',
  description: '누가 무엇을, 어떤 차례로, 어디를 맡아 할지 정하고 끝까지 돌립니다. AI도 파일도 모릅니다.',
  render: () => <Overview />,
} satisfies BookPage;
