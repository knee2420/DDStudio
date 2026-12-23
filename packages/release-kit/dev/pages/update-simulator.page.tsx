import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { createUpdateController, type UpdateState } from '../../src/update/index';
import { createFakePort, type Outcome } from '../fakePort';

const OUTCOMES: Record<Outcome, string> = { update: '새 버전 있음', none: '최신 버전', 'check-fails': '확인 실패', 'download-fails': '받기 실패 후 재시도' };

function describe(state: UpdateState): string {
  switch (state.step) {
    case 'idle':
      return '아직 확인하지 않았습니다';
    case 'checking':
      return '새 버전을 확인하는 중';
    case 'up-to-date':
      return '최신 버전을 쓰고 있습니다';
    case 'available':
      return `${state.version} 버전을 받을 수 있습니다`;
    case 'downloading':
      return `${state.version} 받는 중 ${Math.round(state.percent)}%`;
    case 'ready':
      return `${state.version} 준비됨. 다시 시작하면 설치됩니다`;
    case 'error':
      return `${state.during === 'check' ? '확인하지' : '받지'} 못했습니다: ${state.message}`;
  }
}

function Simulator({ log }: { log: (message: string) => void }) {
  const [outcome, setOutcome] = useState<Outcome>('update');
  const controller = useMemo(() => createUpdateController(createFakePort(outcome, () => log('앱을 다시 시작해 설치'))), [outcome, log]);
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const canDownload = state.step === 'available' || (state.step === 'error' && state.during === 'download');
  return (
    <>
      <div className="db-row">
        {(Object.keys(OUTCOMES) as Outcome[]).map((key) => (
          <Button key={key} size="sm" variant={key === outcome ? 'primary' : 'outline'} onClick={() => setOutcome(key)}>{OUTCOMES[key]}</Button>
        ))}
      </div>
      <div className="db-pane">
        <div className="db-row">
          <Badge variant={state.step === 'error' ? 'danger' : state.step === 'ready' ? 'success' : 'neutral'}>{state.step}</Badge>
          <span role="status" data-testid="message">{describe(state)}</span>
        </div>
        <div className="db-row">
          <Button size="sm" onClick={() => controller.check()}>업데이트 확인</Button>
          <Button size="sm" disabled={!canDownload} onClick={() => controller.download()}>받기</Button>
          <Button size="sm" variant="primary" disabled={state.step !== 'ready'} onClick={() => controller.install()}>다시 시작해 설치</Button>
        </div>
      </div>
    </>
  );
}

export default {
  group: '업데이트',
  order: 1,
  title: 'Update Simulator',
  badge: 'update',
  exportPath: 'release-kit/update',
  description: '가짜 서버로 업데이트가 있을 때·없을 때·실패할 때의 흐름을 봅니다.',
  spec: [
    { name: 'check / download', type: '() => Promise<void>', description: '실패해도 던지지 않고 error 상태가 된다' },
    { name: 'install', type: '() => boolean', description: 'ready가 아니면 아무것도 하지 않는다' },
  ],
  render: (log) => <Simulator log={log} />,
} satisfies BookPage;
