import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { TaskRequest } from 'contracts';
import { createNodeRequester } from 'web-crawler/node';
import { openFakeWeb } from 'web-crawler/testkit';
import { extractPage } from 'web-crawler';
import { Emitter } from '../../src/base/common/event';
import { ApprovalPolicySetting, ConfirmTrashSetting, ExecutionPolicySetting, approvalOf, executionOf } from '../../src/platform/agentTasks/common/agentPermissions';
import { AllowAgentGrant, IApprovalHostService, ITaskHostService, ListAgentGrants, RevokeAgentGrant } from '../../src/platform/agentTasks/common/agentTasks';
import '../../src/platform/agentTasks/node/approvalService';
import { IBackgroundTasksHostService } from '../../src/platform/backgroundTasks/common/backgroundTasks';
import '../../src/platform/backgroundTasks/node/backgroundTasksHostService';
import { IRequestPipeline } from '../../src/platform/pipeline/common/requestPipeline';
import { hostContributions } from '../../src/platform/instantiation/common/contributions';
import { getSingletonServices } from '../../src/platform/instantiation/common/extensions';
import { InstantiationService } from '../../src/platform/instantiation/common/instantiation';
import { IWindowChannel } from '../../src/platform/ipc/common/channels';
import { ContractPeer, createTransportPair } from '../../src/platform/ipc/common/ipc';
import { ILogService } from '../../src/platform/log/common/log';
import { readSetting } from '../../src/platform/settings/node/settingsStorageService';
import { IDatabase } from '../../src/platform/storage/common/storage';
import { openDatabase } from '../../src/platform/storage/node/databaseService';
import { ITelemetryService, NoTelemetry } from '../../src/platform/telemetry/common/telemetry';
import { IWebContentExtractor } from '../../src/platform/webContentExtractor/common/webContentExtractor';
import { IWebCrawlerHostService, IWebEngine } from '../../src/platform/webCrawler/common/webCrawler';
import '../../src/platform/webCrawler/node/webCrawlerHostService';
import { IWorkspaceHostService } from '../../src/platform/workspaces/common/workspaces';
import { ISourceHostService } from '../../src/workbench/contrib/sources/common/sourceHost';
import { AllowWebGrant, ListWebGrants, RevokeWebGrant } from '../../src/workbench/contrib/webCrawl/common/webCrawl';
import '../../src/workbench/contrib/webCrawl/node/webCrawl.host.contribution';
import '../../src/workbench/contrib/webCrawl/node/agent/webTools';

const cleanups: (() => Promise<unknown> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

const baseRequest = (overrides: Partial<TaskRequest> = {}) =>
  TaskRequest.parse({
    taskId: 't1',
    conversationId: 'c1',
    prompt: '질문',
    context: [],
    activeDocument: null,
    openDocuments: [],
    snapshotIds: [],
    claimId: null,
    allowed: [],
    scope: { uris: [], sourceIds: [], web: 'on' },
    permission: 'ask',
    limits: { minutes: 5, rounds: 5, cost: null },
    previousReview: [],
    resume: false,
    ...overrides,
  });

describe('전역 에이전트 권한 설정과 웹·도구 항상 허용', () => {
  it('전역 기본 설정은 도구 자율 실행(auto) + 결과 승인 대기(review)이며 execution/approval 조합이 독립 동작한다', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dd-perm-db-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
    const database = await openDatabase({ databasePath: join(dir, 'store.db'), backupsPath: join(dir, 'backups') });
    cleanups.push(() => database.close());

    expect(await readSetting(database, ExecutionPolicySetting)).toBe('auto');
    expect(await readSetting(database, ApprovalPolicySetting)).toBe('review');
    expect(await readSetting(database, ConfirmTrashSetting)).toBe(true);

    expect(executionOf(baseRequest({ permission: 'ask', execution: 'auto', approval: 'review' }))).toBe('auto');
    expect(approvalOf(baseRequest({ permission: 'ask', execution: 'auto', approval: 'review' }))).toBe('review');
    expect(executionOf(baseRequest({ permission: 'ask' }))).toBe('ask');
    expect(approvalOf(baseRequest({ permission: 'allow_edits' }))).toBe('immediate');
    // 「승인받고 고치기」여도 설정에서 바로 저장하라고 했으면 따른다
    expect(approvalOf(baseRequest({ permission: 'ask', approval: 'immediate' }))).toBe('immediate');
    expect(executionOf(baseRequest({ permission: 'read_only', execution: 'ask' }))).toBe('auto');
    expect(approvalOf(baseRequest({ permission: 'read_only', approval: 'immediate' }))).toBe('review');
  });

  it('설정 UI용 IPC로 도구 항상 허용과 웹사이트별(내부망·조작) 권한을 추가·조회·철회할 수 있다', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dd-perm-host-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
    const web = await openFakeWeb({ agentName: 'DDStudio' });
    cleanups.push(() => web.close());
    const database = await openDatabase({ databasePath: join(dir, 'store.db'), backupsPath: join(dir, 'backups') });
    cleanups.push(() => database.close());

    const [windowSide, hostSide] = createTransportPair();
    const [window, channel] = [new ContractPeer(windowSide), new ContractPeer(hostSide)];
    const workspace = { id: 'ws-1', files: {} } as never;
    const workspaces = { current: workspace, require: () => workspace, onDidChange: new Emitter().event };

    const services = new InstantiationService(getSingletonServices(), [
      [IDatabase, database],
      [IWindowChannel, channel as never],
      [IWorkspaceHostService, workspaces],
      [ITelemetryService, new NoTelemetry()],
      [ITaskHostService, { onDidEnd: new Emitter().event, get: async () => null } as never],
      [IRequestPipeline, { run: async (_: unknown, work: () => unknown) => work() } as never],
      [ILogService, { info: () => undefined, warn: () => undefined, error: () => undefined }],
      [IWebContentExtractor, { canSearch: false, extract: async (source: never) => extractPage(source) } as never],
      [IWebEngine, { request: createNodeRequester({ allowInside: () => true, cookies: () => '' }), browser: { render: () => Promise.reject(new Error('no browser')) }, signIn: async () => undefined, signOut: async () => undefined }],
      [ISourceHostService, { add: async () => ({ info: { sourceId: 's1', title: '' } }) } as never],
    ]);
    const running = hostContributions.start(services);
    const approvals = services.get(IApprovalHostService);
    const crawler = services.get(IWebCrawlerHostService);
    const tasks = services.get(IBackgroundTasksHostService);
    await tasks.start();
    cleanups.push(async () => {
      await tasks.close();
      running.dispose();
      services.dispose();
    });

    // 1. 도구 항상 허용 등록/조회/거두기
    await window.call(AllowAgentGrant, { subject: 'workspace.saveImage' });
    await window.call(AllowAgentGrant, { subject: 'workspace.move' });
    expect((await window.call(ListAgentGrants, {})).grants.map((g) => g.subject).sort()).toEqual(['workspace.move', 'workspace.saveImage']);
    expect(await approvals.alwaysGranted()).toContain('workspace.saveImage');
    await window.call(RevokeAgentGrant, { subject: 'workspace.move' });
    expect((await window.call(ListAgentGrants, {})).grants.map((g) => g.subject)).toEqual(['workspace.saveImage']);
    await window.call(RevokeAgentGrant, { subject: 'workspace.saveImage' });
    expect((await window.call(ListAgentGrants, {})).grants).toEqual([]);

    // 2. 웹사이트별 권한 추가/조회/거두기
    await window.call(AllowWebGrant, { kind: 'press', site: 'http://localhost:5190/' });
    await window.call(AllowWebGrant, { kind: 'inside', site: 'localhost:5190' });
    expect(await crawler.grants.hasCap('press', 'localhost:5190')).toBe(true);
    expect((await window.call(ListWebGrants, {})).grants).toHaveLength(2);
    await window.call(RevokeWebGrant, { kind: 'press', site: 'localhost:5190' });
    expect(await crawler.grants.hasCap('press', 'localhost:5190')).toBe(false);
    expect((await window.call(ListWebGrants, {})).grants).toEqual([{ kind: 'inside', site: 'localhost:5190', signedIn: false }]);

    // 내 로그인으로 여는 것과 보고 있는 탭을 읽는 것은 미리 허락해 둘 수 없다
    for (const kind of ['signedIn', 'readTab']) await expect(window.call(AllowWebGrant, { kind, site: 'example.com' } as never)).rejects.toThrow();
  });
});
