import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AgentInfo, TaskId } from 'contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Emitter } from '../../src/base/common/event';
import { firstLineOf } from '../../src/platform/agentHost/node/agentHost';
import { IAgentRunHostService, type RunEnd } from '../../src/platform/agentRuns/common/agentRuns';
import '../../src/platform/agentRuns/node/agentRunHostService';
import { ITaskHostService } from '../../src/platform/agentTasks/common/agentTasks';
import { GetBackgroundTasks, IBackgroundTasksHostService } from '../../src/platform/backgroundTasks/common/backgroundTasks';
import '../../src/platform/backgroundTasks/node/backgroundTasksHostService';
import { IRequestPipeline } from '../../src/platform/pipeline/common/requestPipeline';
import { getSingletonServices } from '../../src/platform/instantiation/common/extensions';
import { InstantiationService } from '../../src/platform/instantiation/common/instantiation';
import { IWindowChannel } from '../../src/platform/ipc/common/channels';
import { ContractPeer, createTransportPair } from '../../src/platform/ipc/common/ipc';
import { ILogService } from '../../src/platform/log/common/log';
import { IDatabase } from '../../src/platform/storage/common/storage';
import { openDatabase } from '../../src/platform/storage/node/databaseService';
import { ITelemetryService, NoTelemetry } from '../../src/platform/telemetry/common/telemetry';

let folder: string;
const closers: (() => Promise<void>)[] = [];
beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), 'dd-runs-'))));
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
  rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

/** DB와 엔진은 진짜다. 시킨 일의 기록만 흉내 낸다 */
async function openHost() {
  const database = await openDatabase({ databasePath: join(folder, 'store.db'), backupsPath: join(folder, 'backups') });
  const [windowSide, hostSide] = createTransportPair();
  const [window, channel] = [new ContractPeer(windowSide), new ContractPeer(hostSide)];
  const ended = new Emitter<{ taskId: TaskId; how: RunEnd }>();
  const services = new InstantiationService(getSingletonServices(), [
    [IDatabase, database],
    [IWindowChannel, channel as never],
    [ITelemetryService, new NoTelemetry()],
    [ITaskHostService, { onDidEnd: ended.event, get: async () => null, requireRunning: (taskId: TaskId) => ({ run: { request: { prompt: `\n  ${taskId}를 고쳐 줘\n둘째 줄` } } }) } as never],
    [IRequestPipeline, { run: async (_: unknown, work: () => unknown) => work() } as never],
    [ILogService, { info: () => undefined, warn: () => undefined, error: () => undefined }],
  ]);
  const runs = services.get(IAgentRunHostService);
  const background = services.get(IBackgroundTasksHostService);
  await background.start();
  const stops: string[] = [];
  runs.onDidRequestStop(({ taskId, agentId }) => stops.push(`${taskId}/${agentId}`));
  let closed: Promise<void> | undefined;
  const close = () => (closed ??= (async () => {
    await background.close();
    services.dispose();
    await database.close();
  })());
  closers.push(close);
  const list = async () => (await window.call(GetBackgroundTasks, {})).jobs;
  const jobOf = async (title: string) => (await list()).find((job) => job.title.startsWith(title))!;
  const model = () => background.seats().find(({ name }) => name === 'model')!;
  const begin = (taskId: string, onQueued = () => {}) => {
    const abort = new AbortController();
    const state = { entered: false, failed: null as unknown, abort };
    void runs.begin(taskId, { runId: `run-${taskId}`, signal: abort.signal, onQueued }).then(() => (state.entered = true), (error: unknown) => (state.failed = error));
    return state;
  };
  const end = (taskId: string, how: RunEnd = 'done') => ended.fire({ taskId, how });
  return { runs, background, stops, close, list, jobOf, model, begin, end };
}
const helper = (agentId: string): AgentInfo => ({ agentId, parentId: 'main', name: agentId, kind: 'general', status: 'working' });

it('대화 여섯을 함께 시키면 넷이 돌고, 하나가 끝날 때마다 다음 차례가 온다', async () => {
  const { begin, end, jobOf, model, list } = await openHost();
  const queued = vi.fn();
  const all = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => begin(id, () => queued(id)));
  await vi.waitFor(() => expect(all.filter(({ entered }) => entered)).toHaveLength(4));
  await vi.waitFor(() => expect(queued).toHaveBeenCalledTimes(2));
  expect(model()).toMatchObject({ limit: 4, running: 4, waiting: 2 });
  expect((await list()).map(({ status }) => status).sort()).toEqual(['running', 'running', 'running', 'running', 'waiting', 'waiting']);
  end('a');
  await vi.waitFor(() => expect(all[4]!.entered).toBe(true));
  expect(all[5]!.entered).toBe(false);
  expect(await jobOf('a를 고쳐 줘')).toMatchObject({ status: 'done', label: '대화', taskId: 'a', canRerun: false });
  for (const id of ['b', 'c', 'd', 'e']) end(id);
  await vi.waitFor(() => expect(all[5]!.entered).toBe(true));
  end('f');
  await vi.waitFor(() => expect(model().running).toBe(0));
});

it('「작업」에서 멈추면 에이전트에게 알리고, 정말 멈춘 뒤에 멈춤이 된다', async () => {
  const { begin, end, jobOf, background, stops } = await openHost();
  const run = begin('a');
  await vi.waitFor(() => expect(run.entered).toBe(true));
  const { id } = await jobOf('a');
  const stopping = background.stop(id);
  expect(stops).toEqual(['a/main']);
  expect((await jobOf('a')).status).toBe('stopping');
  end('a', 'stopped');
  await stopping;
  expect((await jobOf('a')).status).toBe('stopped');
});

it('줄을 선 것은 어느 쪽에서 멈춰도 바로 빠진다', async () => {
  const { begin, end, jobOf, background, model } = await openHost();
  const working = ['1', '2', '3', '4'].map((id) => begin(id));
  await vi.waitFor(() => expect(working.every(({ entered }) => entered)).toBe(true));
  const [here, chat, gone] = [begin('here'), begin('chat'), begin('gone')];
  await vi.waitFor(() => expect(model().waiting).toBe(3));
  await background.stop((await jobOf('here')).id);
  end('chat', 'stopped');
  gone.abort.abort();
  for (const each of [here, chat, gone]) await vi.waitFor(() => expect(each.failed).toMatchObject({ code: 'cancelled' }));
  await vi.waitFor(() => expect(model()).toMatchObject({ running: 4, waiting: 0 }));
  expect((await jobOf('chat')).status).toBe('stopped');
});

it('실패와 끊김은 멈춤과 다르게 남는다', async () => {
  const { begin, end, jobOf } = await openHost();
  const runs = [begin('a'), begin('b')];
  await vi.waitFor(() => expect(runs.every(({ entered }) => entered)).toBe(true));
  end('a', 'failed');
  end('b', 'cut');
  await vi.waitFor(async () => expect([(await jobOf('a')).status, (await jobOf('b')).status]).toEqual(['failed', 'failed']));
});

it('보조를 부른 넷이 모두 자리를 쥐고 있어도 막히지 않는다', async () => {
  const { runs, begin, end, jobOf, model } = await openHost();
  const mains = ['a', 'b', 'c', 'd'].map((id) => begin(id));
  await vi.waitFor(() => expect(mains.every(({ entered }) => entered)).toBe(true));
  let [now, peak] = [0, 0];
  await Promise.all(['a', 'b', 'c', 'd'].flatMap((id) => [1, 2, 3].map(async (n) => {
    const agentId = `${id}-보조${n}`;
    await runs.addHelper(id, helper(agentId), '자료를 읽는다');
    await runs.beginHelper(id, agentId);
    peak = Math.max(peak, (now += 1));
    await new Promise((resolve) => setTimeout(resolve, 15));
    now -= 1;
    await runs.endHelper(id, agentId, 'done', '읽음');
  })));
  expect(peak).toBe(4);
  // 맡긴 쪽 넷이 자리를 되찾았다
  await vi.waitFor(() => expect(model()).toMatchObject({ running: 4, waiting: 0 }));
  const main = await jobOf('a를');
  expect(await jobOf('a-보조1')).toMatchObject({ label: '보조', parentId: main.id, status: 'done', title: 'a-보조1 · 자료를 읽는다' });
  for (const id of ['a', 'b', 'c', 'd']) end(id);
  await vi.waitFor(() => expect(model().running).toBe(0));
});

it('맡긴 쪽이 멈추면 보조도 멈추고, 보조만 멈추면 맡긴 쪽은 이어 간다', async () => {
  const { runs, begin, end, jobOf, background, stops } = await openHost();
  const main = begin('a');
  await vi.waitFor(() => expect(main.entered).toBe(true));
  for (const id of ['하나', '둘']) {
    await runs.addHelper('a', helper(id), '읽기');
    await runs.beginHelper('a', id);
  }
  const stopping = background.stop((await jobOf('하나')).id);
  expect(stops).toEqual(['a/하나']);
  await Promise.all([runs.endHelper('a', '하나', 'stopped', ''), stopping]);
  expect([(await jobOf('하나')).status, (await jobOf('a를')).finishedAt]).toEqual(['stopped', null]);
  end('a', 'stopped');
  await vi.waitFor(async () => expect([(await jobOf('둘')).status, (await jobOf('a를')).status]).toEqual(['stopped', 'stopped']));
});

it('사람의 답과 뒤의 일을 기다리는 동안 자리를 내놓는다', async () => {
  const { runs, begin, end, jobOf, model } = await openHost();
  const main = begin('a');
  await vi.waitFor(() => expect(main.entered).toBe(true));
  let reply!: (value: string) => void;
  const answered = runs.rest('a', 'main', { question: '어느 말로 쓸까요?' }, () => new Promise<string>((resolve) => (reply = resolve)));
  expect(model().running).toBe(0);
  expect((await jobOf('a')).counts.asking).toBe(1);
  reply('고객');
  expect(await answered).toBe('고객');
  expect(model().running).toBe(1);
  const token = runs.leave('a', 'main', { doing: '맡긴 일을 기다리는 중' });
  expect([model().running, (await jobOf('a')).counts.paused]).toEqual([0, 1]);
  await runs.comeBack(token);
  expect(model().running).toBe(1);
  // 기다리는 채로 끝나도 자리가 새지 않는다
  runs.leave('a', 'main', { doing: '기다림' });
  end('a');
  await vi.waitFor(async () => expect((await jobOf('a')).status).toBe('done'));
  expect(model()).toMatchObject({ running: 0, waiting: 0 });
});

it('앱을 닫으면 기다리지 않고, 다시 켜면 끊긴 것으로 보인다', async () => {
  const first = await openHost();
  const run = first.begin('a');
  await vi.waitFor(() => expect(run.entered).toBe(true));
  const began = Date.now();
  await first.close();
  expect(Date.now() - began).toBeLessThan(2_000);
  const second = await openHost();
  expect(await second.jobOf('a')).toMatchObject({ status: 'interrupted', canRerun: false });
  // 같은 일을 이어 하면 새 줄로 돈다
  const again = second.begin('a');
  await vi.waitFor(() => expect(again.entered).toBe(true));
  expect(second.runs.isCurrent('a', 'run-a')).toBe(true);
  expect(second.runs.isCurrent('a', 'run-old')).toBe(false);
  second.end('a');
});

it('끝난 줄에는 답의 첫 줄이나 안 된 까닭이 남고, 멈춘 것은 멈췄다고 한다', async () => {
  const { runs, begin, end, jobOf } = await openHost();
  for (const id of ['a', 'b', 'c', 'd']) begin(id);
  await vi.waitFor(async () => expect((await jobOf('d를')).status).toBe('running'));
  runs.setResult('a', 'run-a', '세 군데를 고쳤습니다');
  runs.setResult('b', 'run-b', '한도를 넘었습니다');
  runs.setResult('d', '앞서 돌던 것', '남의 답');
  end('a');
  end('b', 'failed');
  end('c', 'stopped');
  end('d');
  await vi.waitFor(async () => expect((await jobOf('d를')).finishedAt).not.toBeNull());
  await vi.waitFor(async () => expect((await jobOf('c를')).finishedAt).not.toBeNull());
  expect(await Promise.all(['a를', 'b를', 'c를', 'd를'].map(async (title) => (await jobOf(title)).note))).toEqual(['세 군데를 고쳤습니다', '한도를 넘었습니다', '도중에 멈췄습니다', '답을 마쳤습니다']);
});

it('답의 첫 줄은 표시를 뗀 글이다', () => {
  expect(firstLineOf('\n\n---\n## **세 군데**를 고쳤습니다\n- 하나')).toBe('세 군데를 고쳤습니다');
  expect(firstLineOf('1. `a.md` 읽음')).toBe('a.md 읽음');
  expect(firstLineOf('```\n')).toBe('');
});
