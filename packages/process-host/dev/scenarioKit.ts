import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { createProcessHost, createProcessPool, type ProcessHost, type ProcessHostError, type ProcessHostOptions, type ProcessPool } from '../src/index';
import { nodeProcess } from '../src/node';
import type { Check, ScenarioInfo, ScenarioResult } from './scenarioTypes';

// 시험 하나를 돌리고 뒷정리하는 도구. 사고 대응 시험과 패키지 시험이 함께 쓴다.

export interface Tools {
  check: (expected: string, pass: boolean, actual: unknown) => void;
  host: (options?: Partial<ProcessHostOptions> & { args?: string[]; execArgv?: string[] }) => ProcessHost;
  pool: (size: number, options?: { maxQueue?: number } & Partial<ProcessHostOptions>) => ProcessPool;
  /** 작업자가 한 단계마다 한 글자씩 적는 파일 */
  workFile: () => { path: string; count: () => number };
  /** 시험이 띄운 프로그램. 끝나면 남은 것을 정리한다 */
  track: (pid: number) => number;
}
export interface Scenario extends ScenarioInfo {
  run: (tools: Tools) => Promise<void>;
}

const modulePath = join(import.meta.dirname, 'sandboxWorker.ts');
export const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
export async function until(condition: () => boolean, timeoutMs = 5_000) {
  const end = Date.now() + timeoutMs;
  while (!condition() && Date.now() < end) await sleep(20);
  return condition();
}
export const failure = (promise: Promise<unknown>): Promise<ProcessHostError | undefined> =>
  promise.then(
    () => undefined,
    (error: ProcessHostError) => error,
  );
export const show = (error: ProcessHostError | undefined) => (error ? `${error.code}: ${error.message}` : '에러 없이 끝남');

export async function runScenario(scenario: Scenario): Promise<ScenarioResult> {
  const checks: Check[] = [];
  const closers: (() => Promise<void>)[] = [];
  const pids: number[] = [];
  let dir: string | undefined;
  const events: string[] = [];
  const started = Date.now();
  const note = (text: string) => events.push(`${String(Date.now() - started).padStart(5)}ms  ${text}`);

  const tools: Tools = {
    check: (expected, pass, actual) => void checks.push({ expected, pass, actual: String(actual) }),
    host({ args, execArgv, ...options } = {}) {
      const host = createProcessHost({ launch: nodeProcess({ modulePath, args, execArgv }), restart: { baseDelayMs: 50 }, ...options });
      host.onStatusChange((s) => note(`${s.state}${s.pid ? ` (pid ${s.pid})` : ''}`));
      closers.push(() => host.stop());
      return host;
    },
    pool(size, options) {
      const pool = createProcessPool({ launch: nodeProcess({ modulePath }), restart: { baseDelayMs: 50 }, ...options, size });
      let last = '';
      pool.onStatusChange((s) => {
        const text = `${s.workers.map((w) => (w.busy ? `${w.state}·일함` : w.state)).join(' | ')}  대기 ${s.queued}`;
        if (text !== last) note((last = text));
      });
      closers.push(() => pool.stop());
      return pool;
    },
    workFile() {
      dir ??= mkdtempSync(join(tmpdir(), 'process-host-scenario-'));
      const path = join(dir, `${Math.random()}.txt`);
      return {
        path,
        count: () => {
          try {
            return readFileSync(path).length;
          } catch {
            return 0;
          }
        },
      };
    },
    track: (pid) => (pids.push(pid), pid),
  };

  try {
    await scenario.run(tools);
  } catch (error) {
    checks.push({ expected: '시험이 끝까지 진행된다', pass: false, actual: error instanceof Error ? error.message : String(error) });
  }
  const ms = Date.now() - started;
  await Promise.all(closers.map((close) => close()));
  for (const pid of pids) if (alive(pid)) process.kill(pid, 'SIGKILL');
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  return { id: scenario.id, pass: checks.length > 0 && checks.every((c) => c.pass), ms, checks, events };
}
