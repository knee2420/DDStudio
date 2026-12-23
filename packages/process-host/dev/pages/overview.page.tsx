import type { BookPage } from 'dev-book';
import type { ReactNode } from 'react';
import '../dev.css';

const link = (slug: string, text: string) => <a href={`#/${slug}`}>{text}</a>;

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <table className="db-spec-table ph-table">
      <thead>
        <tr>{head.map((text) => <th key={text}>{text}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

const Overview = () => (
  <>
    <section className="ph-section">
      <h3>왜 있는가</h3>
      <p>
        무겁거나 믿기 어려운 일(에이전트 실행, 큰 파일 분석)을 앱과 떨어진 프로세스에서 돌립니다. 켜고 끄기만 한다면 Electron의{' '}
        <code>utilityProcess.fork()</code>로 충분합니다. 이 패키지는 그다음, 일이 잘못됐을 때를 책임집니다.
      </p>
      <Table
        head={['생기는 일', 'fork()만 쓰면', '이 패키지가 하는 일', '확인하는 곳']}
        rows={[
          ['일하다 죽음', '기다리던 쪽은 답을 영원히 못 받음', '바로 실패를 알리고, 마지막 출력을 붙이고, 다시 띄움', link('incidents', '사고 대응 시험')],
          ['취소를 무시함', '뒤에서 계속 파일을 고침', '정한 시간 뒤 강제로 끝내고, 실제로 멈춘 뒤에 답함', link('cancel', '취소와 시간 제한')],
          ['켜자마자 계속 죽음', '끝없이 다시 켜거나, 꺼진 채로 둠', '점점 천천히 다시 켜다가 한도를 넘으면 포기', link('restart-rule', '재시작 규칙')],
          ['살아 있지만 멈춤', '알아채지 못함', '주기적으로 확인해 다시 띄움. 오래 걸린다고 알린 일은 기다림', link('incidents', '사고 대응 시험')],
          ['여러 일이 몰림', '한꺼번에 모두 띄움', '정한 수만 돌리고 줄을 세움', link('team', '여러 에이전트 돌리기')],
        ]}
      />
    </section>

    <section className="ph-section">
      <h3>맡는 것과 맡지 않는 것</h3>
      <Table
        head={['역할', '맡는 곳']}
        rows={[
          ['프로세스를 띄우고, 지켜보고, 살리고, 끝내기', <strong>process-host</strong>],
          ['요청·답·진행률·취소 전달하기', <strong>process-host</strong>],
          ['claude, python 같은 외부 프로그램을 실행하고 딸린 것까지 정리하기', <strong>process-host</strong>],
          ['프로세스와 스레드 여러 개에 일 나누기', <strong>process-host</strong>],
          ['작업의 순서, 재시도, 진행률 관리하기', 'background-tasks. 아직 만들지 않음'],
          ['할 일을 디스크에 적어 앱을 껐다 켜도 이어 가기', 'local-store의 작업 대기열'],
          ['에이전트가 실제로 생각하고 도구를 쓰기', 'agent-runtime'],
          ['어떤 일을 누구에게 맡기고, 실패하면 다시 할지 정하기', '앱(apps/desktop). 아직 연결하지 않음'],
        ]}
      />
    </section>

    <section className="ph-section">
      <h3>코어의 구성</h3>
      <p>어떤 외부 패키지가 무엇을 맡는지는 {link('packages', '패키지 목록')}에서 봅니다.</p>
      <Table
        head={['파일', '하는 일']}
        rows={[
          [<code>core/processHost</code>, '프로세스 하나의 상태, 요청, 취소, 건강 검사'],
          [<code>core/processPool</code>, '프로세스 여러 개에 일을 나누고 줄 세우기'],
          [<code>core/restartPolicy</code>, '언제 다시 켜고 언제 포기할지 계산'],
          [<code>core/outputTail</code>, '작업자가 남긴 출력의 마지막 200줄 기억'],
          [<code>adapter/nodeProcess</code>, 'Node 프로세스로 띄우기. 이 스토리북이 쓰는 방식'],
          [<code>adapter/electronProcess</code>, 'Electron utilityProcess로 띄우기. 실제 앱이 쓸 방식'],
          [<code>adapter/command</code>, 'execa로 외부 프로그램을 찾아 실행하고 대화하기'],
          [<code>adapter/threadPool</code>, 'piscina로 계산을 스레드에 나누기'],
          [<code>adapter/inspectTree</code>, 'pidtree와 pidusage로 딸린 프로그램과 사용량 보기'],
          [<code>adapter/killTree</code>, '딸린 프로그램까지 끝내기'],
          [<code>worker</code>, '작업자 쪽에서 요청을 받아 처리하기'],
        ]}
      />
    </section>

    <section className="ph-section">
      <h3>프로세스의 상태</h3>
      <Table
        head={['상태', '뜻', '다음 상태']}
        rows={[
          [<code>idle</code>, '아직 켠 적 없음', 'starting'],
          [<code>starting</code>, '켜는 중. 첫 응답을 기다림', 'running · restarting · stopping'],
          [<code>running</code>, '일을 받을 수 있음', 'restarting · stopping'],
          [<code>restarting</code>, '죽어서 다시 켜는 중', 'running · failed · stopping'],
          [<code>stopping</code>, '끄는 중. 안 꺼지면 강제로 끝냄', 'stopped'],
          [<code>stopped</code>, '우리가 껐음', 'starting'],
          [<code>failed</code>, '여러 번 죽어서 포기함. start()로 다시 시도', 'starting'],
        ]}
      />
    </section>

    <section className="ph-section">
      <h3>실패의 종류</h3>
      <Table
        head={['code', '뜻', '앱이 할 일']}
        rows={[
          [<code>remote_error</code>, '일이 실패함. 프로세스는 멀쩡함', '이유를 보여 준다'],
          [<code>process_exited</code>, '일하던 프로세스가 죽음', '다시 해도 되는 일이면 다시 맡긴다. output에 마지막 출력이 있다'],
          [<code>cancelled</code>, '취소함. forced면 강제로 끝냄', '강제였다면 고치다 만 파일이 있는지 확인한다'],
          [<code>timeout</code>, '제한 시간을 넘김', '시간을 늘리거나 일을 나눈다'],
          [<code>queue_full</code>, '기다리는 일이 너무 많음', '잠시 뒤 다시 맡긴다'],
          [<code>not_running</code>, '켜져 있지 않음', 'start()를 먼저 부른다'],
          [<code>not_found</code>, '실행할 프로그램이 이 컴퓨터에 없음', '설치 방법을 안내한다'],
          [<code>start_failed</code>, '계속 죽어서 켜지 못함', 'output을 보여 주고 사용자에게 알린다'],
        ]}
      />
    </section>
  </>
);

export default {
  group: '소개',
  order: 1,
  title: '역할과 구조',
  badge: '먼저 읽기',
  exportPath: 'process-host',
  description: '이 패키지가 무엇을 책임지고, 무엇은 다른 곳에 맡기는지 정리합니다.',
  render: () => <Overview />,
} satisfies BookPage;
