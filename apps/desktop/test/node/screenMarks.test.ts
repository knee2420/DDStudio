import type { ScreenMark } from 'contracts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Emitter } from '../../src/base/common/event';
import { ObservableValue } from '../../src/base/common/observable';
import { TaskEnded, ITaskHostService } from '../../src/platform/agentTasks/common/agentTasks';
import { hostContributions } from '../../src/platform/instantiation/common/contributions';
import { getSingletonServices } from '../../src/platform/instantiation/common/extensions';
import { InstantiationService } from '../../src/platform/instantiation/common/instantiation';
import { IAgentChannel, IWindowChannel, IWorkbenchChannel } from '../../src/platform/ipc/common/channels';
import { ContractPeer, createTransportPair } from '../../src/platform/ipc/common/ipc';
import { IDatabase } from '../../src/platform/storage/common/storage';
import { openDatabase } from '../../src/platform/storage/node/databaseService';
import { IWorkspaceHostService } from '../../src/platform/workspaces/common/workspaces';
import { IScreenMarksService, ShowMarks } from '../../src/workbench/contrib/screenMarks/common/screenMarks';
import '../../src/workbench/contrib/screenMarks/browser/screenMarksService';
import '../../src/workbench/contrib/screenMarks/node/screenMarks.host.contribution';
import '../../src/workbench/contrib/screenMarks/node/agent/screenMarkTools';
import { IWorkspaceService } from '../../src/workbench/services/workspace/common/workspace';

let folder: string;
const closers: (() => Promise<unknown> | void)[] = [];

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dd-screen-marks-'));
});

afterEach(async () => {
  for (const close of closers.splice(0).toReversed()) await close();
  rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const markOf = (jobId: string, markId: string, label: string): ScreenMark => ({
  markId,
  taskId: jobId,
  agentId: 'main',
  group: label,
  target: { uri: '회의록.md', sourceId: null, snapshotId: null, anchor: { kind: 'node', nodeId: `n_${markId}`, range: null }, label },
  kind: '근거',
  shape: 'highlight',
  tone: 'info',
  label,
  note: null,
  fields: [],
  linkTo: [],
  askable: false,
});

async function openHarness(existingDbPath?: string) {
  const dbPath = existingDbPath ?? join(folder, 'store.db');
  const database = await openDatabase({ databasePath: dbPath, backupsPath: join(folder, 'backups') });
  const [browserSide, hostSide] = createTransportPair();
  const [workbenchPeer, hostChannel] = [new ContractPeer(browserSide), new ContractPeer(hostSide)];
  const [agentSide] = createTransportPair();
  const agentPeer = new ContractPeer(agentSide);
  const workspace = { id: 'ws-1', name: '테스트', path: folder, rootPath: folder };

  const hostServices = new InstantiationService(getSingletonServices(), [
    [IDatabase, database],
    [IWindowChannel, hostChannel as never],
    [ITaskHostService, { onDidEnd: new Emitter().event, requireRunning: () => undefined } as never],
    [IWorkspaceHostService, { require: () => workspace } as never],
  ]);
  const runningHost = hostContributions.start(hostServices);

  const browserServices = new InstantiationService(getSingletonServices(), [
    [IWorkbenchChannel, workbenchPeer as never],
    [IAgentChannel, agentPeer as never],
    [IWorkspaceService, { onDidOpen: new Emitter().event, state: new ObservableValue({ current: workspace }) } as never],
  ]);
  const screenMarks = browserServices.get(IScreenMarksService);

  closers.push(async () => {
    browserServices.dispose();
    runningHost.dispose();
    hostServices.dispose();
    await database.close();
  });

  return { dbPath, hostChannel, workbenchPeer, screenMarks };
}

it('작업 완료(TaskEnded) 뒤에도 표시가 남고, 후속 작업 시 기존 표시는 자동으로 off되며 on/off/done 이 DB에 유지된다', async () => {
  const first = await openHarness();
  await vi.waitFor(() => expect(first.screenMarks.jobs.get()).toEqual([]));

  // Job 1 표시 → TaskEnded 뒤에도 켜진(on) 채로 유지
  first.hostChannel.notify(ShowMarks, { taskId: 'job_1', marks: [markOf('job_1', 'm1', '핵심 1')], remove: [] });
  first.hostChannel.notify(TaskEnded, { taskId: 'job_1', how: 'done' });
  await vi.waitFor(() => expect(first.screenMarks.jobs.get()).toHaveLength(1));
  expect(first.screenMarks.jobs.get()[0]!.status).toBe('on');
  expect(first.screenMarks.all.get().map((m) => m.markId)).toEqual(['m1']);

  // 이어서 Job 2 가 표시 → 섞이지 않게 Job 1 은 자동 off, Job 2 만 on
  first.hostChannel.notify(ShowMarks, { taskId: 'job_2', marks: [markOf('job_2', 'm2', '후속 2')], remove: [] });
  await vi.waitFor(() => expect(first.screenMarks.jobs.get()).toHaveLength(2));
  expect(first.screenMarks.jobs.get().find((j) => j.jobId === 'job_1')?.status).toBe('off');
  expect(first.screenMarks.jobs.get().find((j) => j.jobId === 'job_2')?.status).toBe('on');
  expect(first.screenMarks.all.get().map((m) => m.markId)).toEqual(['m2']);

  // 수동으로 Job 1 다시 on / Job 2 done(이력으로 보내기)
  await first.screenMarks.setJobStatus('job_1', 'on');
  await first.screenMarks.setJobStatus('job_2', 'done');
  expect(first.screenMarks.all.get().map((m) => m.markId)).toEqual(['m1']);
  expect(first.screenMarks.jobs.get().find((j) => j.jobId === 'job_2')?.status).toBe('done');

  // 다시 열어도 on / done 상태와 표시가 복원된다
  const reloaded = await openHarness(first.dbPath);
  await vi.waitFor(() => expect(reloaded.screenMarks.jobs.get()).toHaveLength(2));
  expect(reloaded.screenMarks.jobs.get().find((j) => j.jobId === 'job_1')?.status).toBe('on');
  expect(reloaded.screenMarks.jobs.get().find((j) => j.jobId === 'job_2')?.status).toBe('done');
  expect(reloaded.screenMarks.all.get().map((m) => m.markId)).toEqual(['m1']);
});
