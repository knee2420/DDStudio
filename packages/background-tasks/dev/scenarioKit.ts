import { setTimeout as sleep } from 'node:timers/promises';
import { TaskError, type JobView, type TaskKind } from '../src/index';
import type { Check, ScenarioInfo, ScenarioResult } from './scenarioTypes';
import { openWorld, type World, type WorldOptions } from './world';
import { openCrawlWorld, type CrawlWorld, type CrawlWorldOptions } from './world/crawlWorld';

// 시험 하나를 돌리고 뒷정리하는 도구. 스토리북과 자동 시험이 함께 쓴다.

export interface Tools {
  check: (expected: string, pass: boolean, actual: unknown) => void;
  note: (text: string) => void;
  world: (options?: WorldOptions) => Promise<World>;
  /** 진짜 web-crawler와 agent-runtime을 등록한 세계 */
  crawlWorld: (options?: CrawlWorldOptions) => Promise<CrawlWorld>;
}
export interface Scenario extends ScenarioInfo {
  run: (tools: Tools) => Promise<void>;
}

export async function until(condition: () => boolean, timeoutMs = 5_000) {
  const end = Date.now() + timeoutMs;
  while (!condition() && Date.now() < end) await sleep(10);
  return condition();
}
export const refusal = (promise: Promise<unknown>) =>
  promise.then(
    () => '받아들임',
    (error: unknown) => (error instanceof TaskError ? `${error.code}: ${error.message}` : String(error)),
  );
export const tally = ({ counts }: JobView) =>
  Object.entries({ 됨: counts.done, 일부: counts.partial, '안 됨': counts.failed, 멈춤: counts.stopped, 끊김: counts.interrupted, '아직': counts.waiting + counts.running + counts.paused + counts.asking + counts.retrying + counts.stopping })
    .filter(([, count]) => count > 0)
    .map(([name, count]) => `${name} ${count}`)
    .join(' · ');
export const itemOf = (job: JobView | null, label: string) => {
  const item = job?.items.find((one) => one.label === label);
  if (!item) throw new Error(`${label}이 없습니다`);
  return item;
};

/** 시험마다 필요한 짧은 종류를 만든다. 입력은 이름의 목록이다 */
export const quickKind = (name: string, run: TaskKind<string[], string>['run'], more: Partial<TaskKind<string[], string>> = {}): TaskKind<string[], string> => ({
  name,
  label: name,
  parse: (input) => input as string[],
  split: (names) => names.map((key) => ({ key, input: key })),
  uses: ['model'],
  afterRestart: 'continue',
  run,
  ...more,
});

export async function runScenario(scenario: Scenario): Promise<ScenarioResult> {
  const checks: Check[] = [];
  const events: string[] = [];
  const worlds: World[] = [];
  const started = Date.now();
  /** 상태가 바뀌는 과정을 적고, 시험이 끝나면 닫는다 */
  function watch(world: World) {
    worlds.push(world);
    const last = new Map<string, string>();
    world.tasks.onChange((jobId) => {
      const job = world.tasks.get(jobId);
      const text = job && `${job.title}: ${tally(job)}`;
      if (text && text !== last.get(jobId)) note(text);
      if (text) last.set(jobId, text);
    });
  }
  const note = (text: string) => void events.push(`${String(Date.now() - started).padStart(5)}ms  ${text}`);
  try {
    await scenario.run({
      note,
      check: (expected, pass, actual) => void checks.push({ expected, pass, actual: String(actual) }),
      async world(options) {
        const world = await openWorld(options);
        watch(world);
        return world;
      },
      async crawlWorld(options) {
        const world = await openCrawlWorld(options);
        watch(world);
        return world;
      },
    });
  } catch (error) {
    checks.push({ expected: '시험이 끝까지 진행된다', pass: false, actual: error instanceof Error ? (error.stack ?? error.message) : String(error) });
  }
  const ms = Date.now() - started;
  for (const world of worlds) await world.close();
  return { id: scenario.id, pass: checks.length > 0 && checks.every((check) => check.pass), ms, checks, events };
}
