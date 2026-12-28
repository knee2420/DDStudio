import { Badge } from 'design-kit/core/display/badge';
import { useSyncExternalStore } from 'react';
import { createPipeline, type Outcome, type Pipeline, type RunOptions, type Stage } from '../src/index';

export interface Context {
  /** 단계가 한 일. 순서를 눈으로 본다 */
  log: string[];
}
interface View {
  order: { name: string; kind: 'run' | 'wrap' }[];
  states: Record<string, StageState>;
  attempts: Record<string, number>;
  outcome: Outcome<Context> | null;
  isRunning: boolean;
  log: readonly string[];
}

export const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => (clearTimeout(timer), reject(signal.reason)), { once: true });
  });

/** 화면에 보이는 pipeline 하나. 단계의 상태는 around로 지켜본다 */
export class Demo {
  readonly pipeline: Pipeline<Context>;
  context: Context = { log: [] };
  private view: View = { order: [], states: {}, attempts: {}, outcome: null, isRunning: false, log: [] };
  private readonly listeners = new Set<() => void>();
  private abort = new AbortController();

  constructor(stages: readonly Stage<Context>[]) {
    this.pipeline = createPipeline({ name: '문서 열기', stages });
    this.pipeline.around(async ({ stage, attempt }, next) => {
      if (stage === null) return next();
      this.set({ states: { ...this.view.states, [stage]: 'running' }, attempts: { ...this.view.attempts, [stage]: attempt } });
      try {
        await next();
        this.set({ states: { ...this.view.states, [stage]: 'done' }, log: [...this.context.log] });
      } catch {
        this.set({ states: { ...this.view.states, [stage]: 'failed' }, log: [...this.context.log] });
      }
    });
    this.reorder();
  }
  subscribe = (listener: () => void) => (this.listeners.add(listener), () => void this.listeners.delete(listener));
  getView = () => this.view;
  private set(change: Partial<View>) {
    this.view = { ...this.view, ...change };
    this.listeners.forEach((listener) => listener());
  }
  reorder() {
    this.set({ order: this.pipeline.stages() });
  }
  insert(stage: Stage<Context>) {
    const remove = this.pipeline.use(stage);
    this.reorder();
    return () => (remove(), this.reorder());
  }
  async run(options: RunOptions = {}) {
    if (this.view.isRunning) return;
    this.abort = new AbortController();
    if (!options.from) this.context = { log: [] };
    this.set({ isRunning: true, states: {}, attempts: {}, outcome: null, log: [...this.context.log] });
    const outcome = await this.pipeline.run(this.context, { signal: this.abort.signal, ...options });
    this.set({ isRunning: false, outcome, log: [...this.context.log] });
  }
  /** 실패한 단계부터 다시 */
  resume() {
    const { outcome } = this.view;
    if (outcome?.status === 'failed') void this.run({ from: outcome.stage });
  }
  cancel = () => this.abort.abort(new Error('사람이 그만둠'));
}

export const RESULT = { denied: ['warning', '막힘'], done: ['success', '끝남'], stopped: ['neutral', '도중에 마침'], failed: ['danger', '실패'], cancelled: ['neutral', '취소됨'] } as const;

export type StageState = 'running' | 'done' | 'denied' | 'failed';
interface StageLineProps {
  order: readonly { name: string; kind: string; required?: boolean }[];
  states: Readonly<Record<string, StageState | undefined>>;
  attempts?: Readonly<Record<string, number>>;
}
export function StageLine({ order, states, attempts = {} }: StageLineProps) {
  return (
    <ol className="pl-line" aria-label="도는 순서" data-testid="order">
      {order.map(({ name, kind, required }) => (
        <li key={name} data-stage={name} data-kind={kind} data-state={states[name]}>
          <strong>{name}</strong>
          <small>{kind === 'wrap' ? '감쌈' : kind === 'handle' ? '실제 일' : '차례'}{required && ' · 필수'}{(attempts[name] ?? 1) > 1 && ` · ${attempts[name]}번째`}</small>
        </li>
      ))}
    </ol>
  );
}

export function DemoView({ demo }: { demo: Demo }) {
  const { order, states, attempts, outcome, isRunning, log } = useSyncExternalStore(demo.subscribe, demo.getView);
  const [variant, label] = outcome ? RESULT[outcome.status] : (['neutral', isRunning ? '도는 중' : '아직 돌리지 않음'] as const);
  return (
    <div className="db-pane">
      <StageLine order={order} states={states} attempts={attempts} />
      <div className="db-row">
        <Badge variant={variant} data-testid="outcome">{label}</Badge>
        {outcome && 'stage' in outcome && outcome.stage && <span data-testid="where">멈춘 곳: {outcome.stage}</span>}
        {outcome && 'error' in outcome && <span data-testid="why">{(outcome.error as Error).message}</span>}
      </div>
      <pre className="db-pre" data-testid="log" aria-label="한 일">{log.join('\n') || '아직 한 일이 없습니다'}</pre>
    </div>
  );
}
