import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useRef, useState } from 'react';
import { createOrchestration, type ConflictDecision, type RunEvent, type RunHandle, type RunState, type StepState, type StepStatus } from '../../src/index';
import { createMemoryFolder } from '../memoryFolder';
import { FILES, SCENARIOS, type Scenario } from '../scenarios';
import '../dev.css';

const STATUS: Record<StepStatus, string> = {
  waiting: '기다림',
  running: '하는 중',
  merging: '합치는 중',
  conflict: '겹침',
  done: '됨',
  bypassed: '지나감',
  failed: '안 됨',
  blocked: '못 함',
  cancelled: '그만둠',
};
const RUN: Record<RunState['status'], string> = { running: '도는 중', done: '모두 됨', partial: '일부만 됨', failed: '안 됨', stopped: '멈춤', cancelled: '그만둠' };
const toneOf = (status: string) => (status === 'done' ? 'success' : ['running', 'merging'].includes(status) ? 'accent' : ['failed', 'cancelled'].includes(status) ? 'danger' : 'neutral');

function describe(event: RunEvent, nameOf: (id: string) => string): string | null {
  switch (event.type) {
    case 'run':
      return `전체: ${RUN[event.status]}`;
    case 'step':
      return `${nameOf(event.stepId)}: ${STATUS[event.from]} → ${STATUS[event.to]}${event.failure ? ` (${event.failure.message})` : ''}`;
    case 'waiting':
      return `${nameOf(event.stepId)}: ${whyWaiting(event.for, event.steps.map(nameOf))}`;
    case 'added':
      return `일을 더함: ${event.steps.map(nameOf).join(', ')}`;
    default:
      return null;
  }
}
const whyWaiting = (what: 'steps' | 'seat' | 'area', names: string[]) =>
  what === 'seat' ? '빈 자리를 기다림' : `${names.join(', ')} 끝나기를 기다림${what === 'area' ? ' (고치는 곳이 겹침)' : ''}`;

function Console({ log }: { log: (message: string) => void }) {
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [state, setState] = useState<RunState | null>(null);
  const [files, setFiles] = useState<Record<string, string>>(FILES);
  const [lines, setLines] = useState<string[]>([]);
  const answers = useRef(new Map<string, (decision: ConflictDecision) => void>());
  const current = useRef<{ run: RunHandle; engine: ReturnType<typeof createOrchestration> } | null>(null);
  const busy = state?.status === 'running';

  const follow = (engine: ReturnType<typeof createOrchestration>, run: RunHandle) => {
    current.current = { engine, run };
    setState(run.state());
    void run.done.then((last) => {
      setState(last);
      log(`끝남: ${RUN[last.status]}`);
    });
  };

  const begin = (next: Scenario) => {
    const folder = createMemoryFolder(FILES);
    setScenario(next);
    setLines([]);
    setFiles(folder.files());
    const nameOf = (id: string) => current.current?.run.state().plan.steps.find((step) => step.id === id)?.title ?? id;
    const engine = createOrchestration({
      workspaces: folder.workspaces,
      run: (order, context) => next.run(order, context, folder),
      decideConflict: ({ stepId }) => new Promise((resolve) => answers.current.set(stepId, resolve)),
      onEvent: (event) =>
        // 시작하면서 부를 때는 아직 손잡이가 없다
        queueMicrotask(() => {
          const text = describe(event, nameOf);
          if (text) setLines((old) => [...old, text]);
          setState(current.current!.run.state());
          setFiles(folder.files());
        }),
    });
    follow(engine, engine.start(next.plan, { id: next.name }));
  };

  const answer = (id: string, decision: ConflictDecision) => {
    answers.current.get(id)?.(decision);
    answers.current.delete(id);
  };
  const again = state?.steps.filter(({ status }) => status === 'failed' || status === 'cancelled').map(({ id }) => id) ?? [];
  const titles = new Map(state?.plan.steps.map((step) => [step.id, step.title ?? step.id]));

  const card = (step: StepState) => {
    const title = titles.get(step.id)!;
    return (
      <section key={step.id} className="oc-step" data-status={step.status} aria-label={title}>
        <div className="oc-head">
          <strong>{title}</strong>
          <Badge variant={toneOf(step.status)}>{STATUS[step.status]}</Badge>
        </div>
        {step.writes.length > 0 && <span className="oc-muted">맡은 곳: {step.writes.map(({ path, mode }) => (mode === 'whole' ? `${path} (폴더째)` : path)).join(', ')}</span>}
        {step.waitingFor && <span className="oc-muted">{whyWaiting(step.waitingFor.what, step.waitingFor.steps.map((id) => titles.get(id)!))}</span>}
        {step.failure && <span>{step.failure.message}</span>}
        {typeof step.result === 'string' && <span>{step.result}</span>}
        {step.status === 'conflict' && (
          <>
            {step.conflicts.map(({ path, message }) => <span key={path}>{path}: {message}</span>)}
            <div className="db-row">
              <Button size="xs" variant="primary" onClick={() => answer(step.id, 'again')}>새 모습에서 다시</Button>
              <Button size="xs" variant="outline" onClick={() => answer(step.id, 'drop')}>버리기</Button>
            </div>
          </>
        )}
        {busy && ['waiting', 'running'].includes(step.status) && (
          <div>
            <Button size="xs" variant="outline" aria-label={`${title} 그만두기`} onClick={() => current.current?.run.cancelStep(step.id)}>그만두기</Button>
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="oc-stack">
      <div className="db-row">
        {SCENARIOS.map((one) => (
          <Button key={one.name} size="sm" variant={scenario === one ? 'primary' : 'outline'} disabled={busy} onClick={() => begin(one)}>
            {one.name}
          </Button>
        ))}
      </div>
      {!scenario && <p className="oc-muted">위에서 하나를 고르면 돌기 시작합니다.</p>}
      {scenario && state && (
        <>
          <p className="oc-muted">{scenario.about}</p>
          <div className="db-row">
            <Badge variant={toneOf(state.status)} data-testid="run">{RUN[state.status]}</Badge>
            <Button size="sm" variant="outline" disabled={!busy} onClick={() => current.current?.run.stop()}>하던 것만 끝내고 멈추기</Button>
            <Button size="sm" variant="outline" disabled={!busy} onClick={() => current.current?.run.cancel()}>모두 그만두기</Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || (state.status !== 'stopped' && again.length === 0)}
              onClick={() => {
                const { engine } = current.current!;
                follow(engine, engine.resume(state, { again }));
              }}
            >
              {again.length > 0 ? '안 된 것만 다시' : '이어서 하기'}
            </Button>
          </div>
          <div className="oc-steps">{state.steps.map(card)}</div>
          <section className="oc-section">
            <h3>폴더의 지금 모습</h3>
            <pre className="db-pre" data-testid="files">{Object.entries(files).map(([path, text]) => `${path}\n  ${text.replaceAll('\n', '\n  ')}`).join('\n')}</pre>
          </section>
          <section className="oc-section">
            <h3>일어난 차례</h3>
            <pre className="db-pre oc-log" data-testid="log">{lines.join('\n')}</pre>
          </section>
        </>
      )}
    </div>
  );
}

export default {
  group: '직접 해 보기',
  order: 2,
  title: '오케스트레이션 콘솔',
  badge: '실제 엔진',
  exportPath: 'orchestration',
  description: '에이전트와 폴더는 메모리의 가짜이고, 차례·겹침·합치기·이어 하기는 실제 엔진이 합니다.',
  render: (log) => <Console log={log} />,
} satisfies BookPage;
