import type { BookPage } from 'dev-book';
import { useState } from 'react';
import { BackendCard, QuotaMeters } from '../../src/react';
import '../dev.css';

const meters = [
  { id: 'a', label: '5시간', usedPercent: 40, remaining: null, limit: null, unit: null, resetsAt: Date.UTC(2027, 0, 1, 3) },
  { id: 'b', label: '분당 요청', usedPercent: 95, remaining: 3, limit: 60, unit: '번', resetsAt: null },
  { id: 'c', label: '이번 주', usedPercent: null, remaining: null, limit: null, unit: null, resetsAt: null },
];

function Demo({ log }: { log: (message: string) => void }) {
  const [selected, setSelected] = useState('api');
  const pick = (id: string) => () => (setSelected(id), log(`고름: ${id}`));
  return (
    <div className="db-stack" style={{ display: 'grid', gap: 'var(--dd-space-3)' }}>
      <BackendCard title="내 키" detail="API 키로 바로 부릅니다" status="connected" statusText="이어짐" selected={selected === 'api'} onSelect={pick('api')}><QuotaMeters meters={meters} /></BackendCard>
      <BackendCard title="내 구독" detail="깔아 둔 에이전트에게 맡깁니다" status="ready" statusText="확인 전" selected={selected === 'acp'} onSelect={pick('acp')} />
      <BackendCard title="회사 서버" detail="회사가 정해 준 주소로 씁니다" status="missing" statusText="키가 없음" selected={false} />
    </div>
  );
}

export default {
  group: '연결',
  order: 1,
  title: '연결 카드',
  badge: 'BackendCard',
  exportPath: 'agent-ui/react',
  description: '에이전트를 무엇으로 돌릴지 고르는 카드와 남은 양 막대. 모르는 값은 막대로 그리지 않습니다.',
  render: (log) => <Demo log={log} />,
} satisfies BookPage;
