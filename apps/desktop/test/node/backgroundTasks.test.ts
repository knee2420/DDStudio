import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TaskError, type TaskKind } from 'background-tasks';
import type { MetricRecord, SpanRecord, TelemetryRecord } from 'telemetry';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Emitter } from '../../src/base/common/event';
import { ITaskHostService } from '../../src/platform/agentTasks/common/agentTasks';
import { BackgroundTasksChanged, BY_PERSON, describeItems, GetBackgroundTask, GetBackgroundTasks, IBackgroundTasksHostService, StopBackgroundTask, type TaskItem } from '../../src/platform/backgroundTasks/common/backgroundTasks';
import '../../src/platform/backgroundTasks/node/backgroundTasksHostService';
import { IRequestPipeline, type RequestAsk } from '../../src/platform/pipeline/common/requestPipeline';
import { getSingletonServices } from '../../src/platform/instantiation/common/extensions';
import { InstantiationService } from '../../src/platform/instantiation/common/instantiation';
import { AppError } from '../../src/platform/ipc/common/appError';
import { IWindowChannel } from '../../src/platform/ipc/common/channels';
import { ContractPeer, createTransportPair } from '../../src/platform/ipc/common/ipc';
import { ILogService } from '../../src/platform/log/common/log';
import { IDatabase } from '../../src/platform/storage/common/storage';
import { openDatabase } from '../../src/platform/storage/node/databaseService';
import { agentFlow, ITelemetryService } from '../../src/platform/telemetry/common/telemetry';
import { createTelemetryHost } from '../../src/platform/telemetry/node/telemetryHostService';

let folder: string;
const closers: (() => Promise<void>)[] = [];
beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), 'dd-background-'))));
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
  rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

/** 앱의 본체를 켠다. DB와 재는 도구는 진짜다. 같은 폴더로 다시 부르면 껐다 켠 것이다 */
async function openHost(kinds: TaskKind[]) {
  const database = await openDatabase({ databasePath: join(folder, 'store.db'), backupsPath: join(folder, 'backups') });
  const telemetry = createTelemetryHost({ folder: join(folder, 'telemetry'), attributes: {} });
  const [windowSide, hostSide] = createTransportPair();
  const [window, channel] = [new ContractPeer(windowSide), new ContractPeer(hostSide)];
  const ended = new Emitter<{ taskId: string; how: 'done' | 'stopped' | 'failed' | 'cut' }>();
  const services = new InstantiationService(getSingletonServices(), [
    [IDatabase, database],
    [IWindowChannel, channel as never],
    [ITelemetryService, telemetry.service],
    [ITaskHostService, { onDidEnd: ended.event, get: async () => null } as never],
    [IRequestPipeline, { run: async ({ feature }: RequestAsk, work: () => unknown) => {
      if (feature !== null) throw new AppError('needs_plan', '요금제가 필요합니다');
      return work();
    } } as never],
    [ILogService, { info: () => undefined, warn: () => undefined, error: () => undefined }],
  ]);
  const tasks = services.get(IBackgroundTasksHostService);
  for (const kind of kinds) tasks.registerKind(kind);
  await tasks.start();
  let closed: Promise<void> | undefined;
  /** 앱을 끄는 차례 그대로 */
  const close = () => (closed ??= (async () => {
    await tasks.close();
    services.dispose();
    await database.close();
    await telemetry.dispose();
  })());
  closers.push(close);
  return { tasks, window, ended, telemetry, close };
}
const kind = (run: TaskKind<string[], string>['run'], more: Partial<TaskKind<string[], string>> = {}): TaskKind<string[], string> => ({
  name: 'test.work',
  label: '시험하는 일',
  parse: (input) => input as string[],
  split: (names) => names.map((name) => ({ key: name, input: name })),
  uses: ['cpu'],
  afterRestart: 'continue',
  run,
  ...more,
});
const records = (part = 'tasks'): TelemetryRecord[] => {
  const file = join(folder, 'telemetry', part, 'records.jsonl');
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as TelemetryRecord) : [];
};
const spans = (name: string) => records().filter((record): record is SpanRecord => record.kind === 'span' && record.name === name);
const metrics = (name: string) => records().filter((record): record is MetricRecord => record.kind === 'metric' && record.name === name);
const untilStopped = (signal: AbortSignal) => new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));

it('정한 수만큼만 함께 돌고, 화면은 번호를 받아 읽는다', async () => {
  let [now, peak] = [0, 0];
  const { tasks, window } = await openHost([kind(async (name) => {
    peak = Math.max(peak, (now += 1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    now -= 1;
    if (name === '3') throw new TaskError('not_found', '없습니다');
    return { summary: '됨', result: { name } };
  })]);
  const heard = new Set<string>();
  window.on(BackgroundTasksChanged, ({ jobIds }) => jobIds.forEach((id) => heard.add(id)));
  const job = await tasks.submit({ kind: 'test.work', input: ['1', '2', '3', '4', '5', '6'], owner: BY_PERSON });
  const done = await tasks.wait(job.id);
  expect(peak).toBe(2);
  expect(done.status).toBe('partial');
  await vi.waitFor(() => expect([...heard]).toEqual([job.id]));
  const { jobs, seats } = await window.call(GetBackgroundTasks, {});
  expect(jobs).toMatchObject([{ id: job.id, taskId: null, status: 'partial', canRerun: true, counts: { done: 5, failed: 1 } }]);
  expect(seats).toContainEqual({ name: 'cpu', limit: 2, running: 0, waiting: 0 });
  const { job: opened } = await window.call(GetBackgroundTask, { jobId: job.id });
  expect(opened!.items[2]).toMatchObject({ status: 'failed', failure: { code: 'not_found' } });
  expect(await tasks.result(done.items[0]!.id)).toEqual({ name: '1' });
});

it('여럿인 일은 몇 개가 왜 안 됐는지를 한 줄로 알린다', () => {
  const item = (more: Partial<TaskItem>): TaskItem => ({ id: 'i', key: 'k', label: '하나', status: 'done', attempts: 1, doing: null, progress: null, startedAt: 1, finishedAt: 2, retryAt: null, question: null, questionDetail: null, overdue: false, summary: '됨', missing: null, failure: null, ...more });
  const failed = item({ label: '둘', status: 'failed', failure: { code: 'x', message: '없는 주소입니다', temporary: false } });
  const running = item({ label: '셋', status: 'running', finishedAt: null, summary: null, doing: '읽는 중', progress: { done: 1, total: 4 } });
  expect(describeItems([item({}), failed])).toBe('2개 가운데 1개 안 됨. 둘: 없는 주소입니다');
  expect(describeItems([item({}), failed, running])).toBe('셋: 읽는 중 1/4');
  expect(describeItems([item({}), item({})])).toBe('2개를 마쳤습니다');
  expect(describeItems([item({}), item({ status: 'stopped' })])).toBe('2개 가운데 1개를 하고 멈췄습니다');
  expect(describeItems([item({ status: 'waiting', finishedAt: null, summary: null })])).toBe('차례를 기다립니다');
});

it('요금제에 없는 종류는 시작하지 않는다', async () => {
  const run = vi.fn();
  const { tasks } = await openHost([kind(run, { feature: 'webViewer' })]);
  await expect(tasks.submit({ kind: 'test.work', input: ['1'], owner: BY_PERSON })).rejects.toMatchObject({ code: 'needs_plan' });
  expect(run).not.toHaveBeenCalled();
});

it('에이전트의 일을 멈추면 그 일이 맡긴 것만 멈춘다. 다 된 것으로 끝나면 그대로 둔다', async () => {
  const { tasks, ended } = await openHost([kind((_, { signal }) => untilStopped(signal))]);
  const submit = (owner: string) => tasks.submit({ kind: 'test.work', input: ['1'], owner });
  const [mine, other] = [await submit('task_a'), await submit('task_b')];
  ended.fire({ taskId: 'task_b', how: 'done' });
  ended.fire({ taskId: 'task_a', how: 'stopped' });
  expect((await tasks.wait(mine.id)).status).toBe('stopped');
  expect(tasks.get(other.id)!.finishedAt).toBeNull();
});

it('앱을 껐다 켜면 된 것은 두고 남은 것만 이어서 한다', async () => {
  const ran: string[] = [];
  let hold = true;
  const work = kind(async (name, { signal }) => {
    ran.push(name);
    if (hold && name !== '1') await untilStopped(signal);
    return { summary: '됨', result: name };
  });
  const first = await openHost([work]);
  const job = await first.tasks.submit({ kind: 'test.work', input: ['1', '2', '3'], owner: BY_PERSON });
  await vi.waitFor(() => expect(first.tasks.get(job.id)!.counts).toMatchObject({ done: 1, running: 2 }));
  await first.close();
  // 이어 할 것이므로 실패로 남기지 않는다
  expect(spans('tasks.job')).toMatchObject([{ status: 'ok', attributes: { outcome: 'app_closed' } }]);

  hold = false;
  ran.length = 0;
  const second = await openHost([work]);
  expect((await second.tasks.wait(job.id)).counts.done).toBe(3);
  expect(ran.sort()).toEqual(['2', '3']);
  expect(await second.tasks.result(job.items[0]!.id)).toBe('1');
});

it('추적: 에이전트의 흐름에 이어지고, 기다린 시간과 다시 한 까닭이 남는다. 제목과 이름은 남지 않는다', async () => {
  const { tasks, telemetry, close } = await openHost([kind(async (name, { attempt }) => {
    await new Promise((resolve) => setTimeout(resolve, 30));
    if (name === '비밀 1' && attempt === 1) throw new TaskError('busy', '비밀 서버가 바쁩니다', { temporary: true });
    if (name === '비밀 2') throw new TaskError('login', '비밀 서버에 로그인하세요');
    if (name === '비밀 3') throw new Error('비밀 버그');
    return { summary: '비밀 결과' };
  }, { retry: { times: 1, baseDelayMs: 10 } })]);
  const agent = telemetry.service.flows.begin(agentFlow('task_a'), 'agent.run', { untilEnd: true });
  const job = await tasks.submit({ kind: 'test.work', title: '비밀 제목', input: ['비밀 1', '비밀 2', '비밀 3', '비밀 4'], owner: 'task_a' });
  await tasks.wait(job.id);
  agent.end();
  await close();

  const [whole] = spans('tasks.job');
  expect(whole).toMatchObject({ traceId: agent.traceId, parentId: agent.spanId, attributes: { kind: 'test.work', outcome: 'partial', items: 4, done: 2, failed: 2 } });
  const items = spans('tasks.item');
  expect(items.every(({ parentId }) => parentId === whole!.spanId)).toBe(true);
  const retried = items.find(({ attributes }) => attributes['attempts'] === 2)!;
  expect(retried.events.map(({ name }) => name)).toEqual(['waiting', 'running', 'retrying', 'running']);
  expect(retried.attributes['retry_wait_ms']).toBeGreaterThan(5);
  expect(retried.events[2]).toMatchObject({ attributes: { code: 'busy' } });
  // 까닭을 댄 실패는 오류가 아니고, 뜻밖의 것만 errors에 간다
  expect(items.find(({ attributes }) => attributes['code'] === 'login')).toMatchObject({ status: 'ok', attributes: { outcome: 'failed' } });
  expect(records('errors')).toMatchObject([{ name: 'tasks.item', attributes: { code: 'error' } }]);
  const [wait] = metrics('tasks.wait_ms');
  expect(wait!.window).toMatchObject({ count: 4 });
  expect(wait!.window!.max).toBeGreaterThan(15);
  expect(metrics('tasks.seats').find(({ attributes }) => attributes['resource'] === 'cpu')).toMatchObject({ window: { max: 2 }, attributes: { limit: 2 } });
  expect(readFileSync(join(folder, 'telemetry', 'tasks', 'records.jsonl'), 'utf8') + JSON.stringify(records('errors'))).not.toContain('비밀');
});

it('추적: 멈추라고 했는데 계속 돌면 사건으로 남는다', async () => {
  let let_go = () => {};
  const { tasks, window, close } = await openHost([kind(() => new Promise((resolve) => (let_go = () => resolve({ summary: '늦게 끝남' }))))]);
  const job = await tasks.submit({ kind: 'test.work', input: ['1'], owner: BY_PERSON });
  await vi.waitFor(() => expect(tasks.get(job.id)!.counts.running).toBe(1));
  const stopping = window.call(StopBackgroundTask, { id: job.id });
  await vi.waitFor(() => expect(tasks.get(job.id)!.items[0]!.overdue).toBe(true), { timeout: 5_000 });
  const { jobs } = await window.call(GetBackgroundTasks, {});
  expect(jobs[0]).toMatchObject({ status: 'stopping', overdue: 1 });
  let_go();
  await stopping;
  await close();
  expect(metrics('tasks.overdue_ms')).toHaveLength(1);
  expect(records('incidents')).toMatchObject([{ kind: 'incident', name: 'tasks.overdue_ms', severity: 'warn', category: 'tasks' }]);
});

it('세션에 딸린 일은 세션마다 마지막 것만 남고, 결과가 있는 일은 그대로 남는다', async () => {
  const { tasks, window, telemetry } = await openHost([kind(async (text) => text as never)]);
  tasks.registerKind(kind(async (text) => text as never, { name: 'test.session' }) as never, { endsItself: true, sessionOf: (input) => String(input).split('/')[0]! });
  const submit = async (work: string, input: string) => (await tasks.wait((await tasks.submit({ kind: work, title: input, input: [input], owner: BY_PERSON })).id)).id;
  await submit('test.session', '가/1');
  await submit('test.work', '결과 1');
  await submit('test.session', '나/1');
  await submit('test.session', '가/2');
  await submit('test.work', '결과 2');
  await vi.waitFor(async () => {
    const { jobs } = await window.call(GetBackgroundTasks, {});
    expect(jobs.map(({ title, sessionId }) => [title, sessionId]).sort()).toEqual([['가/2', '가'], ['결과 1', null], ['결과 2', null], ['나/1', '나']].sort());
  });
  await telemetry.service.flush();
  // 어느 세션의 일이었는지와, 정리한 줄의 수가 남는다
  expect(spans('tasks.job').map(({ attributes }) => attributes['session'] ?? null).sort()).toEqual(['가', '가', '나', null, null].sort());
  expect(spans('tasks.tidy').reduce((sum, { attributes }) => sum + Number(attributes['forgotten']), 0)).toBe(1);
});
