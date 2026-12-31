import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLocalLightProvider } from 'filesystem/node';
import { createVersionControl } from 'version-control';
import { createDiskStorage } from 'version-control/node';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Emitter } from '../../src/base/common/event';
import { IEnvironmentService } from '../../src/platform/environment/common/environment';
import { IFileHostService } from '../../src/platform/files/node/fileService';
import { hostContributions } from '../../src/platform/instantiation/common/contributions';
import { getSingletonServices } from '../../src/platform/instantiation/common/extensions';
import { InstantiationService } from '../../src/platform/instantiation/common/instantiation';
import { IWindowChannel } from '../../src/platform/ipc/common/channels';
import { ContractPeer, createTransportPair } from '../../src/platform/ipc/common/ipc';
import { IWorkspaceHostService } from '../../src/platform/workspaces/common/workspaces';
import { ListDocumentVersions, ReadDocumentVersion, SaveDocumentVersion } from '../../src/workbench/contrib/documentVersions/common/documentVersions';
import '../../src/workbench/contrib/documentVersions/node/documentVersions.host.contribution';
import { CommitVersion, CompareVersions, GetVersionStatus, ListVersions, RestoreVersion } from '../../src/workbench/contrib/versions/common/versions';
import '../../src/workbench/contrib/versions/node/versions.host.contribution';

let folder: string;
let vault: string;
const closers: (() => Promise<unknown> | void)[] = [];
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dd-versions-'));
  mkdirSync((vault = join(folder, 'vault')));
});
afterEach(async () => {
  for (const close of closers.splice(0).toReversed()) await close();
  rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
const write = (name: string, text: string) => writeFileSync(join(vault, name), text);
const read = (name: string) => readFileSync(join(vault, name), 'utf8');

async function open() {
  const files = await createLocalLightProvider({ rootDir: vault });
  const [browserSide, hostSide] = createTransportPair();
  const [workbench, channel] = [new ContractPeer(browserSide), new ContractPeer(hostSide)];
  const workspace = { id: 'ws', name: '볼트', rootPath: vault, files };
  const changed = new Emitter<never>();
  const services = new InstantiationService(getSingletonServices(), [
    [IWindowChannel, channel as never],
    [IFileHostService, { onDidChange: changed.event } as never],
    [IWorkspaceHostService, { current: workspace, require: () => workspace, onDidChange: new Emitter().event } as never],
    [IEnvironmentService, { versionsPath: join(folder, 'versions'), documentVersionsPath: join(folder, 'document-versions') } as never],
  ]);
  const running = hostContributions.start(services);
  closers.push(() => {
    running.dispose();
    services.dispose();
  });
  await vi.waitFor(async () => expect((await workbench.call(GetVersionStatus, {})).ready).toBe(true));
  return workbench;
}

it('예전에 저절로 남긴 것만 있으면 커밋이 없는 것이고, 새 커밋이 기준이 되며, 옛것은 지우지 않는다', async () => {
  write('글.md', '예전 글\n');
  const old = createVersionControl(createDiskStorage(join(folder, 'versions', 'ws')));
  await old.checkpoints.create([{ path: '글.md', content: '더 예전 글\n' }], { label: '맡기기 전 · 정리해 줘', authorType: 'agent' });
  const workbench = await open();
  expect((await workbench.call(ListVersions, {})).versions).toEqual([]);
  expect((await workbench.call(GetVersionStatus, {})).baseline).toBeNull();

  const { version, created } = await workbench.call(CommitVersion, { label: '시작' });
  expect({ created, ...version }).toMatchObject({ created: true, label: '시작', parentId: null, changes: [] });
  expect((await workbench.call(ListVersions, {})).versions.map(({ label }) => label)).toEqual(['시작']);
  expect(readdirSync(join(folder, 'versions', 'ws', 'checkpoints'))).toEqual(['cp-0001.json', 'cp-0002.json']);
});

it('커밋마다 앞 커밋에서 바뀐 것이 있고, 옮긴 파일은 옛 자리와 함께 견준다', async () => {
  write('글.md', '첫 줄\n둘째 줄\n셋째 줄\n');
  const workbench = await open();
  const first = (await workbench.call(CommitVersion, { label: '하나' })).version;
  renameSync(join(vault, '글.md'), join(vault, '새 이름.md'));
  const second = (await workbench.call(CommitVersion, {})).version;
  expect(second).toMatchObject({ label: '새 이름 이름 바꿈', parentId: first.id, changeCount: 1, changes: [{ kind: 'renamed', uri: '새 이름.md', oldUri: '글.md' }] });
  expect((await workbench.call(CommitVersion, {})).created).toBe(false);
  const { before, after } = await workbench.call(CompareVersions, { from: first.id, to: second.id, uris: ['새 이름.md', '글.md'] });
  expect([before[0]!.path, after[0]!.path]).toEqual(['글.md', '새 이름.md']);
});

it('커밋으로 되돌려도 문서의 이력은 남고, 되돌리기는 이력도 커밋도 늘리지 않는다', async () => {
  write('글.md', '처음\n');
  const workbench = await open();
  const { version } = await workbench.call(CommitVersion, { label: '시작' });
  write('글.md', '둘째 글\n');
  await workbench.call(SaveDocumentVersion, { uri: '글.md', content: '둘째 글\n' });
  write('글.md', '아직 남기지 않은 셋째 글\n');
  await workbench.call(RestoreVersion, { id: version.id });
  expect(read('글.md')).toBe('처음\n');
  const { versions } = await workbench.call(ListDocumentVersions, { uri: '글.md' });
  expect(versions.map(({ label }) => label)).toEqual(['버전 1']);
  expect((await workbench.call(ReadDocumentVersion, { uri: '글.md', id: versions[0]!.id })).content).toBe('둘째 글\n');
  // 저절로 남는 것이 없고, 기준도 그대로다
  expect(readdirSync(join(folder, 'versions', 'ws', 'checkpoints'))).toHaveLength(1);
  expect((await workbench.call(ListVersions, {})).versions).toHaveLength(1);
  expect(await workbench.call(GetVersionStatus, {})).toMatchObject({ baseline: version.id, changes: [] });
});
