import { beforeEach, expect, it } from 'vitest';
import { createVersionControl, readWorkspace, type ChangeTracker, type WorkspaceHost } from '../src/index';
import { memoryHost } from './helpers';

const long = Array.from({ length: 30 }, (_, i) => `${i}번째 줄입니다`).join('\n');
let host: WorkspaceHost;
let read: string[];
let failure: string | null;
let tracker: ChangeTracker;
const vc = () => createVersionControl();
const seen = () => tracker.getState().changes.map(({ kind, path }) => `${kind} ${path}`);
const write = async (path: string, content: string) => host.write(path, content, await host.read(path));

beforeEach(async () => {
  const real = memoryHost({ 'a.md': '하나', 'b/긴 글.md': long, 'b/c.png': new Uint8Array([1, 2]) }).host;
  [read, failure] = [[], null];
  host = {
    ...real,
    async read(path) {
      if (path === failure) throw new Error('잠겨 있습니다');
      read.push(path);
      return real.read(path);
    },
  };
  const engine = vc();
  const { id } = await engine.checkpoints.create(await readWorkspace(host), { label: '기준' });
  tracker = engine.trackChanges(host);
  await tracker.setBaseline(id);
});

it('읽기 전에는 지워졌다고 말하지 않는다', async () => {
  expect(tracker.getState()).toMatchObject({ changes: [], isReady: false });
  await tracker.refresh();
  expect(tracker.getState()).toMatchObject({ changes: [], isReady: true });
});

it('처음 부를 때는 경로를 줘도 모두 읽고, 그 뒤에는 그 파일만 읽는다', async () => {
  await tracker.refresh(['a.md']);
  expect(new Set(read)).toEqual(new Set(['a.md', 'b/긴 글.md', 'b/c.png']));
  read.length = 0;
  await write('a.md', '둘');
  read.length = 0;
  await tracker.refresh(['a.md']);
  expect(read).toEqual(['a.md']);
  expect(seen()).toEqual(['modified a.md']);
});

it('폴더 경로만 알려 와도 안에서 사라지고 생긴 파일을 찾는다', async () => {
  await tracker.refresh();
  await host.move('b/긴 글.md', 'd/긴 글.md');
  await host.move('b/c.png', 'd/c.png');
  await tracker.refresh(['b', 'd']);
  expect(seen()).toEqual(['moved d/긴 글.md', 'moved d/c.png']);
});

it('이름을 바꾸며 고친 파일을 하나로 묶고, 옮긴 뒤 다시 고쳐도 이어 간다', async () => {
  await tracker.refresh();
  await host.move('b/긴 글.md', 'b/새 이름.md');
  await write('b/새 이름.md', `${long}\n추가`);
  await tracker.refresh(['b/긴 글.md', 'b/새 이름.md']);
  expect(seen()).toEqual(['renamed b/새 이름.md']);
  await write('b/새 이름.md', `${long}\n추가\n또 추가`);
  await tracker.refresh(['b/새 이름.md']);
  expect(tracker.getState().changes).toEqual([{ kind: 'renamed', path: 'b/새 이름.md', oldPath: 'b/긴 글.md', contentChanged: true }]);
});

it('읽지 못하면 앞 모습을 남기고, 다음에 다른 파일만 알려 와도 놓친 파일을 다시 읽는다', async () => {
  await tracker.refresh();
  await write('a.md', '둘');
  await write('b/긴 글.md', '짧게');
  failure = 'a.md';
  await tracker.refresh(['a.md']);
  expect(tracker.getState()).toMatchObject({ changes: [], error: '잠겨 있습니다' });
  failure = null;
  await tracker.refresh(['b/긴 글.md']);
  expect(tracker.getState().error).toBeNull();
  expect(seen()).toEqual(['modified a.md', 'modified b/긴 글.md']);
});

it('목록이 그대로면 알리지 않는다', async () => {
  await tracker.refresh();
  let calls = 0;
  tracker.subscribe(() => (calls += 1));
  await write('a.md', '둘');
  await tracker.refresh(['a.md']);
  await write('a.md', '셋');
  await tracker.refresh(['a.md']);
  expect(calls).toBe(1);
});

it('연달아 불러도 마지막 모습으로 끝나고, 기준을 빼면 비운다', async () => {
  await Promise.all([tracker.refresh(), write('a.md', '둘').then(() => tracker.refresh(['a.md'])), tracker.refresh(['b'])]);
  expect(seen()).toEqual(['modified a.md']);
  await tracker.setBaseline(null);
  expect(seen()).toEqual([]);
  await expect(tracker.setBaseline('없음')).rejects.toThrow('체크포인트가 없습니다');
});
