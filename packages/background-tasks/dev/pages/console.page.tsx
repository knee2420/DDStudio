import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { api, usePoll } from '../api';
import { JobCard, type Act } from '../components/JobCard';
import { PRESETS, type ConsoleView } from '../consoleTypes';
import '../dev.css';

const SEAT_NAMES: Record<string, string> = { network: '네트워크', cpu: 'CPU', model: '모델' };

function Console({ log }: { log: (message: string) => void }) {
  const [view, setView] = usePoll<ConsoleView>('view', 150);
  const [look, setLook] = useState<string>('상황을 하나 고르면 바로 맡깁니다. 여러 번 눌러 한꺼번에 돌려도 됩니다.');
  const [error, setError] = useState<string | null>(null);
  const act: Act = (label, method, input) => {
    setError(null);
    api<ConsoleView>(method, input).then(
      (next) => (setView(next), log(label)),
      (e: Error) => (setError(e.message), log(`${label}: ${e.message}`)),
    );
  };
  if (!view) return <p>준비 중…</p>;
  const roots = view.jobs.filter((job) => !job.parent);
  return (
    <>
      <div className="db-row">
        {PRESETS.map((preset) => (
          <Button key={preset.id} size="sm" variant="outline" onClick={() => (setLook(`볼 것: ${preset.look}`), act(`맡김: ${preset.title}`, 'submit', { id: preset.id }))}>{preset.title}</Button>
        ))}
      </div>
      <p className="db-description">{look}</p>
      {error && <p role="alert">{error}</p>}
      <div className="db-row">
        <Button size="sm" variant="outline" disabled={view.loggedIn} onClick={() => act('로그인함', 'login', {})}>{view.loggedIn ? '로그인됨' : '로그인하기'}</Button>
        <Button size="sm" variant="outline" onClick={() => act('앱이 갑자기 꺼졌다 켜짐', 'crash', {})}>앱이 갑자기 꺼짐</Button>
        <Button size="sm" variant="outline" onClick={() => act(view.sandbox ? '격리할 곳을 없앰' : '격리할 곳을 둠', 'sandbox', { on: !view.sandbox })}>{view.sandbox ? '격리할 곳 없애기' : '격리할 곳 두기'}</Button>
        <Button size="sm" variant="ghost" onClick={() => act('처음부터', 'reset', {})}>처음부터</Button>
      </div>
      <div className="bt-cards" data-testid="seats">
        {view.seats.map((seat) => (
          <div key={seat.name} className="db-pane bt-pane">
            <strong>{SEAT_NAMES[seat.name] ?? seat.name.split(':').at(-1)}</strong>
            <p>{seat.running} / {seat.limit} 씀{seat.waiting > 0 && ` · 줄 ${seat.waiting}`}{seat.coolingUntil !== null && ' · 쉬는 중'}</p>
          </div>
        ))}
      </div>
      {view.heard.length > 0 && (
        <div className="bt-section">
          <h3>맡긴 에이전트가 들은 말</h3>
          <pre className="db-pre" data-testid="heard">{view.heard.join('\n')}</pre>
        </div>
      )}
      {roots.map((job) => <JobCard key={job.id} job={job} jobs={view.jobs} act={act} />)}
    </>
  );
}

export default {
  group: '써 보기',
  order: 10,
  title: '작업 콘솔',
  badge: '7 상황',
  exportPath: 'background-tasks',
  description: '준비된 상황을 맡기고, 멈추고, 안 된 것만 다시 해 봅니다. 웹 서버와 일꾼 프로세스, SQLite는 진짜이고 모델이 하는 일은 시간이 걸리는 흉내입니다.',
  spec: [
    { name: 'submit', type: '({ kind, input, owner, title? }) => Promise<JobView>', description: '디스크에 적고 번호를 바로 준다. 받을 수 없으면 까닭과 함께 거절한다' },
    { name: 'wait', type: '(jobId, signal?) => Promise<JobView>', description: '모든 항목이 끝날 때까지 기다린다' },
    { name: 'rerun', type: '(jobId, keys?) => Promise<JobView>', description: '안 된 것만 다시 한다. keys로 고를 수 있다' },
    { name: 'stop', type: '(jobId 또는 itemId) => Promise<void>', description: '딸린 작업까지 멈추고, 실제로 멈춘 뒤에 끝난다' },
    { name: 'answer', type: '(itemId, value) => boolean', description: '물음에 답한다' },
    { name: 'onFinished', type: '(job) => void', description: '다 끝났을 때 한 번. 맡긴 에이전트를 깨우는 데 쓴다' },
    { name: 'result', type: '(itemId) => Promise<unknown>', description: '큰 결과를 필요할 때 읽는다. 목록에는 짧은 말만 온다' },
  ],
  render: (log) => <Console log={log} />,
} satisfies BookPage;
