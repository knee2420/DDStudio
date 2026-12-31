import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createVersionControl, type CheckpointStorage, type WorkspaceHost } from '../src/index';
import { createDiskStorage } from '../src/node';
import { memoryHost } from './helpers';

let folder: string;
let storage: CheckpointStorage;
let host: WorkspaceHost;
let contents: () => Record<string, unknown>;
let read: string[];
let times: Map<string, number>;
const edit = async (path: string, content: string) => {
  await host.write(path, content, (contents()[path] as string | undefined) ?? null);
  times.set(path, (times.get(path) ?? 0) + 1);
};
/** 앱을 새로 켠 것과 같다 */
const open = () => createVersionControl(storage);

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'vc-index-'));
  storage = createDiskStorage(folder);
  const real = memoryHost({ 'a.md': '하나', 'b.md': '둘', 'c/d.png': new Uint8Array([0, 1, 2]), 'c/같은 글.md': '하나' });
  contents = real.contents;
  [read, times] = [[], new Map()];
  host = {
    ...real.host,
    stamps: async () => new Map((await real.host.list()).map((path) => [path, String(times.get(path) ?? 0)])),
    async read(path) {
      read.push(path);
      return real.host.read(path);
    },
  };
});
afterEach(() => rm(folder, { recursive: true, force: true }));

it('바뀐 것이 없으면 한 파일도 읽지 않고, 새로 남기지도 않는다', async () => {
  const vc = open();
  const first = await vc.save(host, { label: '첫' });
  expect(first.created).toBe(true);
  read.length = 0;
  expect(await vc.save(host, { label: '둘' })).toMatchObject({ created: false, checkpoint: { id: first.checkpoint.id } });
  expect(read).toEqual([]);
});

it('바뀐 파일만 읽어 남기고, 지운 파일은 뺀다', async () => {
  const vc = open();
  await vc.save(host, { label: '첫' });
  await edit('b.md', '둘째');
  await host.remove('c/d.png');
  read.length = 0;
  const { checkpoint } = await vc.save(host, { label: '둘' });
  expect(new Set(read)).toEqual(new Set(['b.md']));
  expect((await vc.checkpoints.files(checkpoint.id)).map(({ path }) => path).sort()).toEqual(['a.md', 'b.md', 'c/같은 글.md']);
  expect((await vc.checkpoints.files(checkpoint.id, ['b.md']))[0]!.content).toBe('둘째');
});

it('앱을 껐다 켜도 그사이 바뀐 파일만 읽는다', async () => {
  await open().save(host, { label: '첫' });
  await edit('a.md', '하나 고침');
  read.length = 0;
  const vc = open();
  const tracker = vc.trackChanges(host);
  await tracker.setBaseline('cp-0001');
  await tracker.refresh();
  expect(read).toEqual(['a.md']);
  expect(tracker.getState().changes.map(({ path }) => path)).toEqual(['a.md']);
});

it('적어 둔 지문이 깨졌으면 모두 다시 읽는다', async () => {
  await open().save(host, { label: '첫' });
  await readFile(join(folder, 'index.json'));
  await writeFile(join(folder, 'index.json'), '{"version":1,"fi');
  read.length = 0;
  expect((await open().save(host, { label: '둘' })).created).toBe(false);
  expect(new Set(read).size).toBe(4);
});

it('감시가 알려 준 파일은 표시가 그대로여도 읽는다', async () => {
  const vc = open();
  const { checkpoint } = await vc.save(host, { label: '첫' });
  const tracker = vc.trackChanges(host);
  await tracker.setBaseline(checkpoint.id);
  await host.write('a.md', '셋째', '하나');
  await tracker.refresh(['a.md']);
  expect(tracker.getState().changes.map(({ path }) => path)).toEqual(['a.md']);
});

it('옮긴 파일을 알려 오면 그 자리만 묻는다. 폴더째 옮겨도 안의 것을 모두 찾는다', async () => {
  const vc = open();
  const { checkpoint } = await vc.save(host, { label: '첫' });
  const asked: (readonly string[] | undefined)[] = [];
  const all = host.stamps!;
  host.stamps = async (within) => (asked.push(within), all());
  const tracker = vc.trackChanges(host);
  await tracker.setBaseline(checkpoint.id);
  await tracker.refresh();
  asked.length = 0;
  read.length = 0;
  await host.move('c/d.png', '새/d.png');
  await host.move('c/같은 글.md', '새/같은 글.md');
  await host.write('알려 오지 않은 글.md', '글', null);
  await tracker.refresh(['c', '새']);
  expect(asked).toEqual([['c', '새']]);
  expect(new Set(read)).toEqual(new Set(['새/d.png', '새/같은 글.md']));
  expect(tracker.getState().changes.map(({ kind, path }) => `${kind} ${path}`).sort()).toEqual(['moved 새/d.png', 'moved 새/같은 글.md']);
});

it('미리 담아 두면 첫 저장은 읽지 않는다. 담는 사이에 고친 글도 맞게 남는다', async () => {
  const vc = open();
  await vc.storeAhead(host);
  expect(await vc.checkpoints.list()).toEqual([]);
  await edit('b.md', '그사이');
  read.length = 0;
  const { checkpoint } = await vc.save(host, { label: '첫' });
  expect(new Set(read)).toEqual(new Set(['b.md']));
  const saved = await vc.checkpoints.files(checkpoint.id);
  expect(Object.fromEntries(saved.map(({ path, content }) => [path, content]))).toEqual(contents());
});

it('되돌리기도 달라진 파일만 읽고, 모두 제 모습으로 돌아온다', async () => {
  const vc = open();
  const before = contents();
  const { checkpoint } = await vc.save(host, { label: '첫' });
  await edit('b.md', '둘째');
  await edit('새.md', '새로');
  await host.remove('c/d.png');
  const changed = contents();
  const now = (await vc.save(host, { label: '지금' })).checkpoint;
  read.length = 0;
  const result = await vc.restore(host, checkpoint.id);
  expect(result.ok).toBe(true);
  expect(contents()).toEqual(before);
  expect(read).not.toContain('a.md');
  for (const path of ['b.md', '새.md', 'c/d.png']) times.set(path, 99);
  await vc.restore(host, now.id);
  expect(contents()).toEqual(changed);
});
