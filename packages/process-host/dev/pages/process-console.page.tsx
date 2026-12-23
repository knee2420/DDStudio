import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { api, usePoll } from '../api';
import type { SandboxView } from '../sandboxApi';

const CALLS = [
  { label: '값 주고받기', method: 'echo', params: { 안녕: '하세요' } },
  { label: '에러 받기', method: 'fail' },
  { label: '버그로 죽이기', method: 'bug' },
  { label: '갑자기 죽이기', method: 'crash' },
  { label: '멈추게 하기', method: 'hang' },
];

function ProcessConsole({ log }: { log: (message: string) => void }) {
  const [view] = usePoll<SandboxView>('view');

  const run = (label: string, action: () => Promise<unknown>) =>
    action().then(
      (result) => log(`${label}: ${JSON.stringify(result) ?? '끝'}`),
      (error: Error) => log(`${label}: ${error.message}`),
    );
  const state = view?.status.state ?? 'idle';
  const running = state === 'running';

  return (
    <>
      <div className="db-row">
        <Badge variant={running ? 'success' : state === 'failed' ? 'danger' : 'neutral'} data-testid="state">{state}</Badge>
        <span className="db-code-pill" data-testid="details">
          pid {view?.status.pid ?? '-'} · 재시작 {view?.status.restarts ?? 0}회 · 마지막 종료 코드 {view?.status.lastExit?.code ?? '-'}
        </span>
      </div>
      <div className="db-row">
        <Button size="sm" variant="primary" onClick={() => run('시작', () => api('start').then(() => 'ok'))}>시작</Button>
        <Button size="sm" variant="outline" onClick={() => run('정지', () => api('stop').then(() => 'ok'))}>정지</Button>
        {CALLS.map(({ label, ...call }) => (
          <Button key={label} size="sm" disabled={!running} onClick={() => run(label, () => api('call', call))}>{label}</Button>
        ))}
      </div>
      <div className="db-compare">
        <div className="db-pane">
          <strong>상태 변화</strong>
          <pre className="db-pre db-pre-tall" data-testid="history">{view?.history.join('\n') || '아직 없음'}</pre>
        </div>
        <div className="db-pane">
          <strong>메시지 추적 (Trace.Verbose)</strong>
          <pre className="db-pre db-pre-tall" data-testid="trace">{view?.trace.join('\n') || '아직 없음'}</pre>
        </div>
      </div>
      <div className="db-pane">
        <strong>작업자가 남긴 출력</strong>
        <pre className="db-pre" data-testid="output">{view?.output.map((line) => line.text).join('\n') || '아직 없음'}</pre>
      </div>
    </>
  );
}

export default {
  group: 'Sandbox 콘솔',
  order: 60,
  title: 'Process Console',
  badge: 'live',
  exportPath: 'process-host/node',
  description: '실제 하위 프로세스를 띄우고 죽이고 멈추게 해, 다시 시작하는 과정을 봅니다. 0.5초마다 확인하고 1.5초 동안 답이 없으면 멈춘 것으로 봅니다.',
  spec: [
    { name: 'start / stop', type: '() => Promise<void>', description: '첫 응답까지 기다림 · 정상 종료 뒤 안 끝나면 강제 종료' },
    { name: 'request', type: '(method, params?, { signal, timeoutMs })', description: '취소와 시간 제한. 프로세스가 죽으면 바로 실패' },
    { name: 'output', type: '() => { source, text }[]', description: '작업자가 남긴 마지막 200줄. 다시 떠도 이어진다' },
    { name: 'onStatusChange', type: '(handler) => unsubscribe', description: '상태가 바뀔 때마다' },
  ],
  render: (log) => <ProcessConsole log={log} />,
} satisfies BookPage;
