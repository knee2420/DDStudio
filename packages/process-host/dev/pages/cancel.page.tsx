import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Toggle, ToggleGroup } from 'design-kit/core/inputs/toggle';
import { useState } from 'react';
import { api, usePoll } from '../api';
import type { CancelView } from '../sandboxApi';
import '../dev.css';

const WORKERS = { polite: '멈춰 달라면 멈추는 일', stubborn: '멈춰 달라 해도 무시하는 일' };
const GRACE = { wait: '안 멈추면 1초 뒤 강제 종료', leave: '부탁만 하고 강제 종료 안 함' };
/** 고른 조합에서 나와야 하는 결과 */
const EXPECTED = {
  polite: {
    wait: '부탁을 듣고 바로 멈춥니다. 강제 종료까지 가지 않습니다.',
    leave: '부탁을 듣고 스스로 멈춥니다. 마침 하던 한 번은 더 고칠 수 있습니다.',
  },
  stubborn: {
    wait: '1초 동안 몇 번 더 고치다가 강제로 꺼집니다. 「취소됨」은 완전히 꺼진 뒤에 나옵니다. 앱이 써야 할 방식입니다.',
    leave: '「취소됨」은 바로 나오지만 일은 뒤에서 끝까지(150번) 계속됩니다. 왜 위험한지 보여 주는 나쁜 예입니다.',
  },
};
const PHASE = { idle: '시작 전', working: '파일 고치는 중', cancelling: '멈추기를 기다리는 중', answered: '답을 받음' };

function Choice<K extends string>({ options, value, onChange }: { options: Record<K, string>; value: K; onChange: (value: K) => void }) {
  return (
    <ToggleGroup value={[value]} onValueChange={([next]) => next && onChange(next as K)}>
      {(Object.keys(options) as K[]).map((key) => <Toggle key={key} value={key}>{options[key]}</Toggle>)}
    </ToggleGroup>
  );
}

function verdict(view: CancelView) {
  if (view.phase !== 'answered' || view.writesAtAnswer === null) return null;
  const after = view.writes - view.writesAtAnswer;
  // 답과 동시에 끝나던 마지막 한 번은 계속 도는 것으로 보지 않는다
  return after > 1
    ? { variant: 'danger' as const, text: `멈추지 않음: 「취소됨」이라고 답한 뒤에도 파일을 ${after}번 더 고쳤습니다` }
    : { variant: 'success' as const, text: '멈춤: 답한 뒤에는 일이 계속되지 않았습니다' };
}

function CancelLab({ log }: { log: (message: string) => void }) {
  const [worker, setWorker] = useState<keyof typeof WORKERS>('stubborn');
  const [grace, setGrace] = useState<keyof typeof GRACE>('wait');
  const [view, setView] = usePoll<CancelView>('cancelView', 150);
  const phase = view?.phase ?? 'idle';
  const act = (label: string, method: string, input?: unknown) =>
    api<CancelView>(method, input).then((next) => (setView(next), log(label)), (error: Error) => log(`${label}: ${error.message}`));
  const result = view && verdict(view);
  return (
    <>
      <div className="db-row">
        <Choice options={WORKERS} value={worker} onChange={setWorker} />
        <Choice options={GRACE} value={grace} onChange={setGrace} />
      </div>
      <p className="db-description" data-testid="expected">예상 결과: {EXPECTED[worker][grace]}</p>
      <div className="db-row">
        <Button size="sm" variant="primary" onClick={() => act(`시작: ${WORKERS[worker]} · ${GRACE[grace]}`, 'cancelStart', { ignoreCancel: worker === 'stubborn', graceMs: grace === 'wait' ? 1_000 : false })}>일 시작</Button>
        <Button size="sm" variant="outline" disabled={phase !== 'working'} onClick={() => act('취소', 'cancelNow')}>취소</Button>
        <Badge variant={phase === 'cancelling' ? 'warning' : phase === 'working' ? 'accent' : 'neutral'} data-testid="phase">{PHASE[phase]}</Badge>
      </div>
      <div className="ph-cards">
        <div className="db-pane ph-pane">
          <strong>작업자가 파일을 고친 횟수</strong>
          <span className="ph-big" data-testid="writes">{view?.writes ?? 0}</span>
          <p>실제 파일을 읽어서 셉니다.</p>
        </div>
        <div className="db-pane ph-pane">
          <strong>답을 받은 순간의 횟수</strong>
          <span className="ph-big">{view?.writesAtAnswer ?? '-'}</span>
          <p>왼쪽 숫자가 이보다 커지면 멈추지 않은 것입니다.</p>
        </div>
        <div className="db-pane ph-pane">
          <strong>받은 답</strong>
          <p>{view?.answer || '아직 없음'}</p>
          <p>재시작 {view?.restarts ?? 0}회</p>
        </div>
      </div>
      {result && <div className="db-row"><Badge variant={result.variant} data-testid="verdict">{result.text}</Badge></div>}
    </>
  );
}

export default {
  group: '코어',
  order: 41,
  title: '취소와 시간 제한',
  badge: '실제 파일',
  exportPath: 'process-host/node',
  description: '일을 시작하고 취소한 뒤, 정말 멈췄는지 파일로 확인합니다. 취소는 먼저 "멈춰 달라"는 부탁이고, 강제 종료는 프로세스를 꺼 버리는 것입니다. 꺼진 프로세스는 부탁을 무시할 수 없습니다.',
  spec: [
    { name: 'signal', type: 'AbortSignal', description: '취소한다. 작업자의 context.signal로 전달된다' },
    { name: 'timeoutMs', type: 'number | false', description: '제한 시간. 넘으면 취소와 똑같이 멈춘다' },
    { name: 'cancelGraceMs', type: 'number | false (기본 2000)', description: '실제로 멈추기를 기다리는 시간. 넘으면 프로세스를 강제로 끝내고, 그 안의 다른 요청도 실패한다' },
    { name: 'error.forced', type: 'boolean', description: '강제로 끝냈는지. 고치다 만 파일이 있을 수 있다' },
  ],
  render: (log) => <CancelLab log={log} />,
} satisfies BookPage;
