import { devApi } from 'dev-book/server';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createProcessHost, createProcessPool, type OutputLine, type ProcessHost, type ProcessHostError, type ProcessPool, type ProcessStatus } from '../src/index';
import { nodeProcess } from '../src/node';
import type { JobSpec, JobView, TeamView } from './jobs';
import { PACKAGE_CHECKS } from './packageChecks';
import { runScenario, type Scenario } from './scenarioKit';
import { SCENARIOS } from './scenarios';

export interface SandboxView {
  status: ProcessStatus;
  history: string[];
  trace: string[];
  output: readonly OutputLine[];
}
export interface CancelView {
  phase: 'idle' | 'working' | 'cancelling' | 'answered';
  /** 지금까지 파일을 고친 횟수 */
  writes: number;
  /** 취소됨이라는 답을 받은 순간의 횟수 */
  writesAtAnswer: number | null;
  answer: string;
  restarts: number;
}

const ALL: Scenario[] = [...SCENARIOS, ...PACKAGE_CHECKS];
const modulePath = join(import.meta.dirname, 'sandboxWorker.ts');

/** 하나를 직접 켜고 끄고 죽여 보는 콘솔 */
function createConsole() {
  let history: string[] = [];
  let trace: string[] = [];
  const host = createProcessHost({
    launch: nodeProcess({ modulePath }),
    health: { intervalMs: 500, timeoutMs: 1500 },
    restart: { baseDelayMs: 400 },
    stopTimeoutMs: 1000,
    onTrace: ({ message, data }) => {
      if (message.includes('host/ping')) return;
      trace = [`${message}${data ? `\n${data}` : ''}`, ...trace].slice(0, 30);
    },
  });
  host.onStatusChange((s) => (history = [...history, `${s.state}${s.pid ? ` (pid ${s.pid})` : ''}`].slice(-30)));
  const view = (): SandboxView => ({ status: host.status(), history, trace, output: host.output() });
  return {
    dispose: () => host.stop(),
    handlers: {
      view,
      start: () => host.start().then(view),
      stop: () => host.stop().then(view),
      call: ({ method, params }: { method: string; params?: unknown }) => host.request(method, params, { timeoutMs: 5000 }),
      reset: async () => {
        await host.stop();
        history = [];
        trace = [];
      },
    },
  };
}

/** 취소했을 때 일이 정말 멈추는지, 작업자가 고치는 파일로 확인한다 */
function createCancelLab(dir: string) {
  const file = join(dir, 'cancel.txt');
  let host: ProcessHost | undefined;
  let abort = new AbortController();
  let phase: CancelView['phase'] = 'idle';
  let writesAtAnswer: number | null = null;
  let answer = '';
  const writes = () => (phase === 'idle' ? 0 : readFileSync(file).length);
  const view = (): CancelView => ({ phase, writes: writes(), writesAtAnswer, answer, restarts: host?.status().restarts ?? 0 });
  return {
    dispose: () => host?.stop(),
    handlers: {
      cancelView: view,
      cancelStart: async ({ ignoreCancel, graceMs }: { ignoreCancel: boolean; graceMs: number | false }) => {
        await host?.stop();
        writeFileSync(file, '');
        const current = (host = createProcessHost({ launch: nodeProcess({ modulePath }), cancelGraceMs: graceMs }));
        abort = new AbortController();
        writesAtAnswer = null;
        answer = '';
        await current.start();
        phase = 'working';
        current.request('agent', { steps: 150, stepMs: 100, file, ignoreCancel }, { signal: abort.signal }).then(
          (result) => String(result),
          (error: ProcessHostError) => `${error.code}: ${error.message}`,
        ).then((text) => {
          if (host !== current) return;
          answer = text;
          writesAtAnswer = readFileSync(file).length;
          phase = 'answered';
        });
        return view();
      },
      cancelNow: () => {
        if (phase === 'working') phase = 'cancelling';
        abort.abort();
        return view();
      },
      cancelReset: async () => {
        await host?.stop();
        host = undefined;
        phase = 'idle';
        answer = '';
        writesAtAnswer = null;
      },
    },
  };
}

/** 여러 프로세스에 일을 나눠 맡긴다 */
function createTeam() {
  let pool: ProcessPool | undefined;
  let jobs: (JobView & { abort: AbortController })[] = [];
  const view = (): TeamView => ({
    workers: pool?.status().workers ?? [],
    jobs: jobs.map(({ abort: _abort, ...job }) => job),
  });
  const run = (target: ProcessPool, spec: JobSpec) => {
    const job: (typeof jobs)[number] = { ...spec, id: jobs.length + 1, state: 'waiting', step: 0, worker: null, message: '', abort: new AbortController() };
    jobs.push(job);
    const params = { steps: spec.steps, stepMs: spec.stepMs, ignoreCancel: spec.kind === 'stubborn', dieAt: spec.kind === 'dies' ? Math.ceil(spec.steps / 2) : undefined };
    target
      .run<string>('agent', params, {
        signal: job.abort.signal,
        onStart: (worker) => Object.assign(job, { state: 'running', worker }),
        onProgress: (step) => (job.step = Number(step)),
      })
      .then(
        (message) => Object.assign(job, { state: 'done', message }),
        (error: ProcessHostError) => {
          job.state = error.code === 'cancelled' ? 'cancelled' : error.code === 'queue_full' ? 'refused' : 'failed';
          job.message = error.output ? `${error.message}\n마지막 출력: ${error.output.split('\n').at(-1)}` : error.message;
        },
      );
  };
  const reset = async () => {
    const old = pool;
    pool = undefined;
    await old?.stop();
    jobs = [];
  };
  return {
    dispose: reset,
    handlers: {
      teamView: view,
      teamRun: async ({ size, maxQueue, jobs: specs }: { size: number; maxQueue: number; jobs: JobSpec[] }) => {
        await reset();
        const next = (pool = createProcessPool({ launch: nodeProcess({ modulePath }), size, maxQueue, cancelGraceMs: 1_000 }));
        for (const spec of specs) run(next, spec);
        return view();
      },
      teamRetry: ({ id }: { id: number }) => {
        const job = jobs.find((j) => j.id === id);
        // 다시 할 때는 죽지 않는 일로 맡긴다. 원인을 고치고 다시 하는 경우다
        if (pool && job) run(pool, { name: `${job.name} (다시)`, kind: 'normal', steps: job.steps, stepMs: job.stepMs });
        return view();
      },
      teamCancel: ({ id }: { id: number }) => {
        jobs.find((j) => j.id === id)?.abort.abort();
        return view();
      },
      teamStop: () => pool?.stop().then(view),
      teamReset: reset,
    },
  };
}

/** 화면의 버튼이 실제 하위 프로세스를 움직인다. */
export const processSandboxApi = () =>
  devApi({
    base: '/api/process',
    create() {
      const dir = mkdtempSync(join(tmpdir(), 'process-host-sandbox-'));
      const parts = [createConsole(), createCancelLab(dir), createTeam()];
      return {
        dispose: async () => {
          await Promise.all(parts.map((part) => part.dispose()));
          rmSync(dir, { recursive: true, force: true });
        },
        handlers: {
          ...Object.assign({}, ...parts.map((part) => part.handlers)),
          scenarios: () => ALL.map(({ run: _run, ...info }) => info),
          runScenario: ({ id }: { id: string }) => {
            const scenario = ALL.find((s) => s.id === id);
            if (!scenario) throw new Error(`모르는 시험: ${id}`);
            return runScenario(scenario);
          },
        },
      };
    },
  });
