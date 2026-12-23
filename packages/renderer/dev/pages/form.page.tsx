import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import type { PdfSession } from '../../src/index';
import { DEFAULT_PROVIDERS, RendererView } from '../../src/react';
import { AgentLog, useAgent, useApproval, type AgentStep } from '../agent';
import '../dev.css';
import { useSample } from '../samples';

const FILL: AgentStep[] = [
  { tool: 'listFields', why: '칸 살펴보기', input: {} },
  { tool: 'fillFields', why: '없는 값을 넣으려다 거절됨', input: { values: { company: '가상 상사', bean: '바닐라 맛' } } },
  { tool: 'fillFields', why: '아는 것만 채우기', input: { values: { company: '가상 상사', headcount: '12', bean: '디카페인', cleaning: true, note: '첫 배송은 1월 첫째 주에 받고 싶습니다.' } } },
];

function Form({ log }: { log: (message: string) => void }) {
  const source = useSample('application');
  const [session, setSession] = useState<PdfSession | null>(null);
  const { lines, busy, work } = useAgent(session, '신청 비서');
  const { approve, dialog } = useApproval();
  const hide = async () => {
    if (!session) return;
    const found = await session.run('search', { text: '0\\d{1,2}-\\d{3,4}-\\s*\\d{4}|[\\w.]+@[\\w.]+\\w', regex: true });
    await work([
      { tool: 'search', why: '전화번호와 이메일 찾기', input: { text: '0\\d{1,2}-\\d{3,4}-\\s*\\d{4}|[\\w.]+@[\\w.]+\\w', regex: true } },
      { tool: 'addMarks', why: '가리기 후보로 표시', input: { marks: found.matches.map((match) => ({ kind: 'redaction', parts: match.parts, text: '개인정보' })) } },
      { tool: 'applyRedactions', why: '영구히 지우기 (허락 필요)', input: {} },
      { tool: 'search', why: '남은 것이 있는지 다시 찾기', input: { text: '010-' } },
    ]);
  };
  return (
    <>
      <div className="db-row">
        <Button variant="primary" disabled={!session || busy} onClick={() => void work(FILL)}>에이전트에게 양식 채우게 하기</Button>
        <Button disabled={!session || busy} onClick={() => void hide()}>개인정보 가리게 하기</Button>
      </div>
      <AgentLog lines={lines} />
      <div className="renderer-demo">
        {source && <RendererView providers={DEFAULT_PROVIDERS} source={source} editable author="나" approve={approve} onSession={setSession} onSave={(bytes) => log(`저장: ${bytes.length.toLocaleString()}바이트`)} />}
      </div>
      {dialog}
    </>
  );
}

export default {
  group: '시나리오',
  order: 3,
  title: '양식과 가리기',
  badge: '승인',
  exportPath: 'renderer/react',
  description: '칸에 직접 써 보거나 에이전트에게 채우게 합니다. 2쪽의 개인정보는 후보로 먼저 표시되고, 영구히 지우기 직전에 허락을 묻습니다. 거절하면 후보만 남아 [표시] 패널에서 하나씩 확인할 수 있습니다.',
  spec: [
    { name: "run('fillFields')", type: '{ values: { 칸 이름: 값 } }', description: '하나라도 잘못되면 아무것도 채우지 않는다' },
    { name: "run('applyRedactions')", type: '{ ids? }', description: '후보의 글과 그림을 지운다. 되돌릴 수 없고, 저장할 때 옛 내용이 남지 않게 파일을 새로 쓴다' },
    { name: 'approve', type: '({ command, agent }) => Promise<boolean>', description: '에이전트의 위험한 명령을 허락할지. 없으면 모두 거절' },
  ],
  render: (log) => <Form log={log} />,
} satisfies BookPage;
