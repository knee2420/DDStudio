import type { BookPage } from 'dev-book';
import type { ReactNode } from 'react';
import '../dev.css';

const link = (slug: string, text: string) => <a href={`#/${slug}`}>{text}</a>;

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <table className="db-spec-table bt-table">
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
    <section className="bt-section">
      <h3>한 작업이 가는 길</h3>
      <Table
        head={['차례', '누가', '하는 일']}
        rows={[
          ['1', '에이전트', '「이 주소 30개를 읽어 줘」라고 맡기고 번호를 바로 받는다. 기다리지 않고 다른 일을 한다'],
          ['2', <strong>background-tasks</strong>, '항목 30개로 나눠 디스크에 적고, 자리가 나는 대로 돌린다. 된 것부터 결과를 저장한다'],
          ['3', <strong>background-tasks</strong>, '잠깐의 실패만 규칙대로 다시 한다. 로그인처럼 다시 해도 소용없는 것은 까닭을 적고 넘어간다'],
          ['4', <strong>background-tasks</strong>, '모두 끝나면 맡긴 에이전트를 한 번 깨운다'],
          ['5', '에이전트', '결과를 보고 안 된 것만 다시 맡기거나, 다른 길을 찾거나, 사람에게 묻는다'],
        ]}
      />
      <p>{link('console', '작업 콘솔')}과 {link('team', '에이전트와 웹')}에서 직접 해 볼 수 있습니다.</p>
    </section>

    <section className="bt-section">
      <h3>맡는 것과 맡지 않는 것</h3>
      <Table
        head={['역할', '맡는 곳']}
        rows={[
          ['항목 나누기, 자리 나누기, 다시 하기, 멈추기, 되살리기, 끝을 알리기', <strong>background-tasks</strong>],
          ['프로세스를 띄우고, 강제로 끝내고, 딸린 것까지 정리하기', 'process-host. place로 받는다'],
          ['어느 페이지를 읽을지, 읽어도 되는지 정하기', 'web-crawler. 여러 쪽을 함께 돌리는 일은 여기서 맡는다'],
          ['디스크에 적기', 'local-store. store로 받는다'],
          ['모델과 이야기하고 도구를 고르기', 'agent-runtime'],
          ['실제 도구 등록, 요금제 확인, 화면, 에이전트 깨우기', '앱(apps/desktop). 아직 연결하지 않음'],
          ['코드를 안전하게 격리하기', '아직 없음. 그래서 코드 실행은 거절한다'],
        ]}
      />
    </section>

    <section className="bt-section">
      <h3>아직 하지 않는 것</h3>
      <Table
        head={['할 일', '언제']}
        rows={[
          ['작업마다 쓴 비용을 세고 한도를 두기', '모델을 쓰는 일을 옮길 때'],
          ['여러 작업이 같은 문서를 고치는 것 알리기', '보조 에이전트를 옮길 때'],
          ['출력에서 열쇠와 개인정보 가리기', '코드 실행을 붙일 때'],
          ['다른 작업이 이미 읽은 주소 다시 쓰기', '웹 읽기를 옮길 때. 지금은 한 작업 안에서만 겹침을 없앤다'],
        ]}
      />
    </section>
  </>
);

export default {
  group: '소개',
  order: 0,
  title: '개요',
  badge: '역할',
  exportPath: 'background-tasks',
  description: '오래 걸리는 도구의 등록소입니다. 등록된 도구에 일을 맡기면 뒤에서 여럿을 함께 돌리고, 끝나면 알려 줍니다.',
  render: () => <Overview />,
} satisfies BookPage;
