import { callApi, type BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useState } from 'react';
import type { RuntimeView } from '../sandboxApi';

const api = <T,>(method: string, input?: unknown) => callApi<T>('/api/runtime', method, input);
const PROVIDERS = ['scripted', 'google-adk'];

function RuntimeConsole({ log }: { log: (message: string) => void }) {
  const [view, setView] = useState<RuntimeView>();
  const refresh = () => api<RuntimeView>('view').then(setView, () => undefined);
  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, 150);
    return () => clearInterval(timer);
  }, []);
  const act = (label: string, method: string, input?: unknown) =>
    api(method, input).then(() => (log(label), refresh()), (error: Error) => log(`${label}: ${error.message}`));

  const events = view?.events ?? [];
  const last = events.at(-1);
  return (
    <>
      <div className="db-row">
        {PROVIDERS.map((id) => (
          <Button key={id} size="sm" variant="primary" disabled={view?.running} onClick={() => act(`${id} 실행`, 'run', { providerId: id })}>{id} 실행</Button>
        ))}
        <Button size="sm" variant="outline" disabled={!view?.running} onClick={() => act('취소', 'cancel')}>취소</Button>
        <Badge data-testid="state" variant={last?.type === 'error' ? 'danger' : view?.running ? 'accent' : 'neutral'}>
          {view?.approval ? '승인 대기' : view?.running ? '실행 중' : last ? (last.type === 'error' ? last.code : last.type) : '대기'}
        </Badge>
      </div>
      {view?.approval && (
        <div className="db-pane" role="alert">
          <span>{view.approval.toolName} 도구가 메모를 바꾸려고 합니다: {JSON.stringify(view.approval.input)}</span>
          <div className="db-row">
            <Button size="sm" variant="primary" onClick={() => act('허용', 'answer', { ok: true })}>허용</Button>
            <Button size="sm" variant="outline" onClick={() => act('거절', 'answer', { ok: false })}>거절</Button>
          </div>
        </div>
      )}
      <div className="db-compare">
        <div className="db-pane">
          <strong>답변</strong>
          <pre className="db-pre" data-testid="answer">{events.map((e) => (e.type === 'text' ? e.delta : '')).join('') || '아직 없음'}</pre>
          <strong>메모 파일</strong>
          <pre className="db-pre" data-testid="note">{view?.note}</pre>
        </div>
        <div className="db-pane">
          <strong>이벤트</strong>
          <pre className="db-pre db-pre-tall">{events.map((e) => JSON.stringify(e)).join('\n') || '아직 없음'}</pre>
        </div>
      </div>
    </>
  );
}

export default {
  group: 'Sandbox 콘솔',
  order: 1,
  title: 'Runtime Console',
  badge: 'live',
  exportPath: 'agent-runtime',
  description: '정해진 답을 주는 모델로 실제 실행 흐름(스트리밍·도구·승인·취소)을 확인합니다. API 키가 필요 없습니다.',
  spec: [
    { name: 'run', type: '({ providerId, sessionId, prompt }) => { events, cancel }', description: '마지막 이벤트는 항상 done 또는 error 하나' },
    { name: 'approve', type: '(request) => Promise<boolean>', description: '상태를 바꾸는 도구마다 묻는다. 없으면 모두 거절' },
  ],
  render: (log) => <RuntimeConsole log={log} />,
} satisfies BookPage;
