import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractPage } from 'web-crawler';
import { createNodeRequester } from 'web-crawler/node';
import { openFakeWeb, type FakeWeb } from 'web-crawler/testkit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Emitter } from '../../src/base/common/event';
import { IApprovalHostService, ITaskHostService } from '../../src/platform/agentTasks/common/agentTasks';
import { getAgentTool, type ToolCall } from '../../src/platform/agentTasks/common/agentTool';
import { AnswerBackgroundTask, GetBackgroundTask, GetBackgroundTasks, IBackgroundTasksHostService, type TaskItem } from '../../src/platform/backgroundTasks/common/backgroundTasks';
import '../../src/platform/backgroundTasks/node/backgroundTasksHostService';
import { IRequestPipeline } from '../../src/platform/pipeline/common/requestPipeline';
import { hostContributions } from '../../src/platform/instantiation/common/contributions';
import { getSingletonServices } from '../../src/platform/instantiation/common/extensions';
import { InstantiationService } from '../../src/platform/instantiation/common/instantiation';
import { IWindowChannel } from '../../src/platform/ipc/common/channels';
import { ContractPeer, createTransportPair } from '../../src/platform/ipc/common/ipc';
import { ILogService } from '../../src/platform/log/common/log';
import { IDatabase } from '../../src/platform/storage/common/storage';
import { openDatabase } from '../../src/platform/storage/node/databaseService';
import { ITelemetryService, NoTelemetry } from '../../src/platform/telemetry/common/telemetry';
import { IWebContentExtractor } from '../../src/platform/webContentExtractor/common/webContentExtractor';
import { IWebEngine } from '../../src/platform/webCrawler/common/webCrawler';
import '../../src/platform/webCrawler/node/webCrawlerHostService';
import { ISourceHostService } from '../../src/workbench/contrib/sources/common/sourceHost';
import { ListWebGrants, RevokeWebGrant, SignInForTask } from '../../src/workbench/contrib/webCrawl/common/webCrawl';
import '../../src/workbench/contrib/webCrawl/node/webCrawl.host.contribution';
import '../../src/workbench/contrib/webCrawl/node/agent/webTools';

let folder: string;
let web: FakeWeb;
const closers: (() => Promise<unknown>)[] = [];
beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'dd-crawl-'));
  web = await openFakeWeb({ agentName: 'DDStudio' });
  closers.push(() => web.close());
});
afterEach(async () => {
  for (const close of closers.splice(0).toReversed()) await close();
  rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

type Added = Parameters<ISourceHostService['add']>[0];

/** 크롤러, 뒤에서 도는 일, DB는 진짜다. 브라우저 대신 Node로 받는다 */
async function openHost() {
  const database = await openDatabase({ databasePath: join(folder, 'store.db'), backupsPath: join(folder, 'backups') });
  const [windowSide, hostSide] = createTransportPair();
  const [window, channel] = [new ContractPeer(windowSide), new ContractPeer(hostSide)];
  const added: Added[] = [];
  const signIns: string[] = [];
  const services = new InstantiationService(getSingletonServices(), [
    [IDatabase, database],
    [IWindowChannel, channel as never],
    [ITelemetryService, new NoTelemetry()],
    [ITaskHostService, { onDidEnd: new Emitter().event, get: async () => null } as never],
    [IApprovalHostService, { alwaysGranted: async () => [] } as never],
    [IRequestPipeline, { run: async (_: unknown, work: () => unknown) => work() } as never],
    [ILogService, { info: () => undefined, warn: () => undefined, error: () => undefined }],
    [IWebContentExtractor, { canSearch: false, extract: async (source: never) => extractPage(source) } as never],
    [IWebEngine, { request: createNodeRequester({ allowInside: ({ origin }) => web.trusted.includes(origin), cookies: () => web.cookie }), browser: { render: () => Promise.reject(new Error('그리는 브라우저가 없다')) }, signIn: async (url: string) => void signIns.push(url), signOut: async () => undefined }],
    [ISourceHostService, { add: async (file: Added) => (added.push(file), { info: { sourceId: `s${added.length}`, title: file.title }, url: file.url }), describe: async (record: unknown) => record, toInfos: async (records: { info: unknown }[]) => records.map(({ info }) => info) } as never],
  ]);
  const running = hostContributions.start(services);
  const tasks = services.get(IBackgroundTasksHostService);
  await tasks.start();
  closers.push(async () => {
    await tasks.close();
    running.dispose();
    services.dispose();
    await database.close();
  });
  const granted: string[] = [];
  /** 에이전트가 도구를 부른 것처럼 */
  const call = (id: string, input: object, { on = false, taskId = 'task_1', signal = new AbortController().signal } = {}) => {
    const finished: string[] = [];
    const reports: { stage?: string | null }[] = [];
    const given = { taskId, signal, state: { run: { request: { scope: { web: on ? 'on' : 'ask' } } } }, report: (progress: object) => reports.push(progress), rest: (_: string, work: () => unknown) => work(), finishAs: (how: string) => finished.push(how), requireGrant: async (subject: string) => void granted.push(subject) } as unknown as ToolCall;
    const output = services.invoke((accessor) => getAgentTool(id)!.run(accessor, input as never, given)) as Promise<{ sources: { title: string }[]; failed: { note: string }[]; left?: number }>;
    return { output, finished, reports };
  };
  /** 화면이 보는 대로, 답을 기다리는 물음 */
  const question = () =>
    vi.waitFor(async () => {
      const { jobs } = await window.call(GetBackgroundTasks, {});
      for (const { id } of jobs) {
        const item: TaskItem | undefined = (await window.call(GetBackgroundTask, { jobId: id })).job?.items.find(({ status }) => status === 'asking');
        if (item) return { jobId: id, item };
      }
      throw new Error('물음이 없다');
    }, 10_000);
  return { window, tasks, added, signIns, granted, call, question };
}

it('에이전트가 준 주소를 읽어 자료로 올린다. 주소를 보고 허락한 사이트는 다시 묻지 않는다', async () => {
  const host = await openHost();
  const { output, finished } = host.call('web.read', { urls: [web.news.url('/articles/1'), web.news.url('/articles/9'), web.guide.url('/docs/old.pdf')] });
  const { sources, failed } = await output;
  expect(host.granted).toEqual(['web.read']);
  expect(sources).toHaveLength(2);
  expect(host.added[0]).toMatchObject({ url: web.news.url('/articles/1'), author: '김시험', taskId: 'task_1' });
  expect(new TextDecoder().decode(host.added[0]!.bytes)).toContain('3억 원');
  expect(new TextDecoder().decode(host.added.find(({ name }) => name.endsWith('.pdf'))!.bytes)).toContain('%PDF');
  expect([failed.length, finished]).toEqual([1, ['partial']]);
  expect((await host.window.call(ListWebGrants, {})).grants).toEqual([]);
}, 20_000);

it('다른 사이트로 옮겨 가면 사람에게 묻는다. 안 된다고 하면 거기는 열지 않는다', async () => {
  const host = await openHost();
  const moved = [...web.old.visits, ...web.news.visits].length;
  expect(moved).toBe(0);
  const target = web.guide.url('/docs/use');
  web.old.set('/there', { status: 302, headers: { location: target } });
  const { output, reports } = host.call('web.read', { urls: [web.old.url('/there')] });
  const { jobId, item } = await host.question();
  expect(item.questionDetail).toMatchObject({ kind: 'consent', sites: [web.guide.site], moved: true });
  expect(reports.at(-1)?.stage).toContain('답해');
  expect(web.guide.visits).toEqual([]);
  expect(jobId).toBeTruthy();
  await host.window.call(AnswerBackgroundTask, { itemId: item.id, value: { allow: [], always: false } });
  await expect(output).resolves.toMatchObject({ sources: [] });
  expect(web.guide.visits).toEqual([]);
}, 20_000);

it('웹을 켜 두었으면 옮겨 간 곳을 묻지 않는다. 로그인은 그래도 묻고, 창을 띄운 뒤 이어 읽는다', async () => {
  const host = await openHost();
  web.old.set('/there', { status: 302, headers: { location: web.guide.url('/docs/use') } });
  const locked = web.members.url('/locked');
  web.members.set('/locked', ({ signedIn }) => (signedIn ? { body: `<title>회원 글</title><article><h1>회원 글</h1><p>${'회원에게만 보이는 긴 본문이다. '.repeat(20)}</p></article>` } : { status: 401 }));
  const { output } = host.call('web.read', { urls: [web.old.url('/there'), locked] }, { on: true });
  const { jobId, item } = await host.question();
  expect(host.granted).toEqual([]);
  expect(item.questionDetail).toMatchObject({ kind: 'login', sites: [web.members.site], url: locked });
  await host.window.call(SignInForTask, { jobId, itemId: item.id });
  expect(host.signIns).toEqual([locked]);
  await host.window.call(AnswerBackgroundTask, { itemId: item.id, value: { allow: [web.members.site], always: true } });
  expect((await output).sources).toHaveLength(2);
  // 앞으로도 허락한 것은 보이고, 거둘 수 있다
  expect((await host.window.call(ListWebGrants, {})).grants).toMatchObject([{ site: web.members.site, signedIn: true }]);
  await host.window.call(RevokeWebGrant, { kind: 'read', site: web.members.site });
  expect((await host.window.call(ListWebGrants, {})).grants).toEqual([]);
  await expect(host.window.call(SignInForTask, { jobId, itemId: item.id })).rejects.toMatchObject({ code: 'not_found' });
}, 30_000);

it('사이트에서 정한 만큼만 모으고 남은 수를 알린다. 멈추면 요청도 멈춘다', async () => {
  const host = await openHost();
  const { left, sources } = await host.call('web.crawl', { url: web.news.url('/'), scope: 'site', maxPages: 3 }).output;
  expect([sources.length <= 3, sources.length > 0, (left ?? 0) > 0]).toEqual([true, true, true]);

  const stop = new AbortController();
  const { output } = host.call('web.crawl', { url: web.news.url('/'), scope: 'site', maxPages: 12 }, { signal: stop.signal, taskId: 'task_2' });
  const before = web.news.visits.length;
  await vi.waitFor(() => expect(web.news.visits.length).toBeGreaterThan(before), 10_000);
  stop.abort();
  await expect(output).rejects.toBeTruthy();
  await vi.waitFor(async () => expect((await host.window.call(GetBackgroundTasks, {})).jobs.every(({ finishedAt }) => finishedAt !== null)).toBe(true), 10_000);
  const after = web.news.visits.length;
  await new Promise((done) => setTimeout(done, 1_500));
  expect(web.news.visits.length).toBe(after);
}, 40_000);
