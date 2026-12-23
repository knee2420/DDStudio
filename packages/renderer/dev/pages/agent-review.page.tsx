import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import type { PdfSession } from '../../src/index';
import { DEFAULT_PROVIDERS, RendererView } from '../../src/react';
import { AgentLog, useAgent, type AgentStep } from '../agent';
import '../dev.css';
import { useSample } from '../samples';

const STEPS: AgentStep[] = [
  { tool: 'info', why: '문서 살펴보기', input: {} },
  { tool: 'outline', why: '목차 보기', input: {} },
  { tool: 'search', why: '해지율이 나오는 곳 찾기', input: { text: '해지율' } },
  { tool: 'addMarks', why: '없는 문장에 표시하려다 거절됨', input: { marks: [{ kind: 'highlight', quote: '해지율은 41%에 달했다. 인상 폭보다' }] } },
  { tool: 'addMarks', why: '핵심 수치와 위험을 한꺼번에 표시', input: { marks: [
    { kind: 'highlight', quote: '2026년 소형 사무실 커피 구독 시장은 1,240억 원으로 추정된다', text: '보고서 첫 문단에 쓸 수치' },
    { kind: 'highlight', quote: '두 번 넘게 올린 업체의 해지율은 31%에 달했다', text: '가장 큰 위험', color: '#ff9fb2' },
    { kind: 'underline', quote: '이틀 안에 수리하는 지역 협력망을 먼저 만든다', text: '실행 제안' },
    { kind: 'note', quote: '표본 오차', text: '표본이 420곳이라 지역별로 나누면 오차가 커집니다. 확인해 주세요.' },
  ] } },
];

function Review({ log }: { log: (message: string) => void }) {
  const source = useSample('report');
  const [session, setSession] = useState<PdfSession | null>(null);
  const { lines, busy, work } = useAgent(session, '조사 에이전트');
  return (
    <>
      <div className="db-row">
        <Button variant="primary" disabled={!session || busy} onClick={() => void work(STEPS)}>에이전트에게 읽고 표시하게 하기</Button>
        <small>끝나면 [옆 패널] → [표시]에서 하나씩 수락하거나 거절해 보세요</small>
      </div>
      <AgentLog lines={lines} />
      <div className="renderer-demo">
        {source && <RendererView providers={DEFAULT_PROVIDERS} source={source} editable author="나" onSession={setSession} onSave={(bytes) => log(`저장: ${bytes.length.toLocaleString()}바이트`)} />}
      </div>
    </>
  );
}

export default {
  group: '시나리오',
  order: 2,
  title: '에이전트 표시 검토',
  badge: '수락·거절',
  exportPath: 'renderer/react',
  description: '에이전트가 도구로 PDF를 읽고 형광펜과 메모를 답니다. 순서는 미리 정해 둔 흉내이지만 도구와 검사는 실제 것입니다. 표시를 수락·거절하고, 고치고, 답글을 달고, 실행 취소로 되돌려 봅니다.',
  spec: [
    { name: 'pdfTools(session, name)', type: 'PdfTool[]', description: '에이전트에게 줄 도구. 이름, 설명, 입력 모양(JSON Schema), 권한이 함께 온다' },
    { name: 'access', type: "'read' | 'write' | 'approve'", description: 'approve는 사용자가 허락해야 실행된다' },
    { name: 'onSession', type: '(session | null) => void', description: '화면에 열린 PDF에 명령을 보내는 창구' },
  ],
  render: (log) => <Review log={log} />,
} satisfies BookPage;
