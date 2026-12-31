import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FileChange } from 'contracts';
import { createMemoryProvider } from 'filesystem';
import { createLocalLightProvider } from 'filesystem/node';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Emitter } from '../../src/base/common/event';
import { createLinkResolver, linkKeys } from '../../src/editor/common/linkResolver';
import { filesUnder, moveAll } from '../../src/platform/files/node/fileService';
import { DocumentIndex } from '../../src/workbench/services/files/browser/documentIndex';
import type { FileMove, IFileService } from '../../src/workbench/services/files/common/fileService';
import type { IWorkspaceService } from '../../src/workbench/services/workspace/common/workspace';

/** 늘어놓는 차례는 컴퓨터의 언어를 따른다 */
const inOrder = (...uris: string[]) => uris.sort(new Intl.Collator().compare);
const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function startIndex(initial: readonly string[]) {
  const provider = createMemoryProvider();
  for (const path of initial) await provider.writeFile(path, '');
  const [changed, moved, opened] = [new Emitter<readonly FileChange[]>(), new Emitter<FileMove>(), new Emitter<void>()];
  const toEntry = ({ path, name, kind }: { path: string; name: string; kind: 'file' | 'directory' }) => ({ uri: path, name, kind });
  const list = vi.fn(async (uri: string, options?: { recursive?: boolean }) => (await provider.listNames(uri, options)).map(toEntry));
  const find = vi.fn(async (uri: string) => provider.find(uri).then((entry) => entry && toEntry(entry)));
  const index = new DocumentIndex({ onDidChange: changed.event, onDidMove: moved.event, list, find } as unknown as IFileService, { onDidOpen: opened.event } as unknown as IWorkspaceService);
  cleanups.push(() => index.dispose());
  const news = vi.fn();
  await index.all();
  index.onDidChange(news);
  list.mockClear();
  const wholeLists = () => list.mock.calls.filter(([uri]) => uri === '').length;
  return { provider, index, news, find, wholeLists, move: (from: string, to: string) => moved.fire({ from, to }), notify: (kind: FileChange['kind'], ...uris: string[]) => changed.fire(uris.map((uri) => ({ kind, uri, oldUri: null }))), reopen: () => opened.fire() };
}

describe('화면의 파일 이름', () => {
  it('옮기면 전체 목록을 다시 읽지 않고 바로 따라가며, 늦게 온 알림에는 다시 알리지 않는다', async () => {
    const { provider, index, news, wholeLists, move, notify } = await startIndex(['가.md', '나.md', 'a/다.md']);
    await provider.rename('가.md', 'b/가.md');
    move('가.md', 'b/가.md');
    expect(await index.all()).toEqual(inOrder('a/다.md', 'b/가.md', '나.md'));
    expect(await index.allFolders()).toEqual(['a', 'b']);
    expect(await index.resolve('가', null)).toBe('b/가.md');
    notify('deleted', '가.md');
    await index.all();
    notify('added', 'b/가.md', 'b');
    await index.all();
    expect(news).toHaveBeenCalledTimes(1);
    expect(wholeLists()).toBe(0);
  });
  it('폴더째 옮기고, 바깥에서 들어온 폴더의 안까지 알고, 지운 폴더의 안을 잊는다', async () => {
    const { provider, index, wholeLists, move, notify } = await startIndex(['a/b/가.md', 'a/나.md', 'ab/다.md']);
    await provider.rename('a', 'c');
    move('a', 'c');
    expect(await index.all()).toEqual(inOrder('ab/다.md', 'c/b/가.md', 'c/나.md'));
    expect(await index.allFolders()).toEqual(['ab', 'c', 'c/b']);
    await provider.writeFile('새/안/라.md', '');
    notify('added', '새');
    expect(await index.all()).toContain('새/안/라.md');
    await provider.moveToTrash('c');
    notify('deleted', 'c');
    expect(await index.all()).toEqual(inOrder('ab/다.md', '새/안/라.md'));
    expect(wholeLists()).toBe(0);
  });
  it('옮겼다가 바로 되돌려 알림이 뒤섞여도 지금 있는 것을 따른다', async () => {
    const { index, move, notify } = await startIndex(['가.md']);
    move('가.md', '나.md');
    move('나.md', '가.md');
    notify('deleted', '가.md');
    notify('added', '나.md');
    notify('deleted', '나.md');
    notify('added', '가.md');
    expect(await index.all()).toEqual(['가.md']);
  });
  it('한꺼번에 많이 바뀌거나 폴더를 바꿔 열면 전체를 다시 읽고, 읽지 못했으면 다음에 다시 읽는다', async () => {
    const { provider, index, find, wholeLists, notify, reopen } = await startIndex(['가.md']);
    const many = Array.from({ length: 201 }, (_, at) => `많이/${at}.md`);
    for (const path of many) await provider.writeFile(path, '');
    notify('added', ...many);
    expect(await index.all()).toHaveLength(202);
    expect([wholeLists(), find.mock.calls.length]).toEqual([1, 0]);
    await provider.moveToTrash('많이');
    reopen();
    expect(await index.all()).toEqual(['가.md']);
    find.mockRejectedValueOnce(new Error('잠겨 있습니다'));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await provider.writeFile('나.md', '');
    notify('added', '나.md');
    await expect(index.all()).rejects.toThrow('잠겨 있습니다');
    expect(await index.all()).toEqual(['가.md', '나.md']);
    quiet.mockRestore();
  });
});

describe('작업 폴더에서', () => {
  async function open(files: readonly string[]) {
    const root = mkdtempSync(join(tmpdir(), 'dd-move-'));
    cleanups.push(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
    for (const path of files) {
      mkdirSync(join(root, path, '..'), { recursive: true });
      writeFileSync(join(root, path), path);
    }
    const provider = await createLocalLightProvider({ rootDir: root });
    cleanups.push(() => provider.dispose());
    return { provider, has: (path: string) => existsSync(join(root, path)) };
  }
  it('여럿 가운데 하나라도 옮기지 못하면 모두 제자리에 둔다', async () => {
    const { provider, has } = await open(['가.md', '나.md', 'a/나.md']);
    await expect(moveAll(provider, [{ from: '가.md', to: 'a/가.md' }, { from: '나.md', to: 'a/나.md' }])).rejects.toThrow('이미 존재');
    expect([has('가.md'), has('나.md'), has('a/가.md')]).toEqual([true, true, false]);
    await moveAll(provider, [{ from: '가.md', to: 'a/가.md' }, { from: '나.md', to: 'b/나.md' }]);
    expect([has('가.md'), has('a/가.md'), has('b/나.md')]).toEqual([false, true, true]);
  });
  it('파일이나 폴더 아래의 것만 보고, 숨은 폴더 안은 하나를 물어도 없는 것이다', async () => {
    const { provider } = await open(['가.md', 'a/나.md', 'a/b/다.md', '.obsidian/app.json', 'node_modules/x.js']);
    const under = async (path: string) => (await filesUnder(provider, path)).map((file) => file.path);
    expect(await under('a')).toEqual(inOrder('a/b/다.md', 'a/나.md'));
    expect(await under('가.md')).toEqual(['가.md']);
    for (const path of ['없음.md', '.obsidian/app.json', '.obsidian', 'node_modules/x.js']) expect(await under(path)).toEqual([]);
  });
});

it('이어지는 링크와 파일은 이름 열쇠가 같다', () => {
  const paths = ['가.md', 'a/가.outline', 'a/b/v1.2.md', 'v1.md', '표.png', 'a/가.md.md', 'A/Big Name.MD', '100%.md', 'a/나.markdown', '점.png.md'];
  const links = createLinkResolver(paths);
  const names = paths.flatMap((path) => [path, path.replace(/\.[^./]+$/, ''), path.split('/').at(-1)!, path.split('/').at(-1)!.replace(/\.[^./]+$/, '')]);
  const targets = [...names, ...names.map(encodeURI), ...names.map((name) => name.toUpperCase()), ...names.map((name) => `../${name}`), ...names.map((name) => ` /${name} `)];
  let found = 0;
  for (const target of targets) {
    for (const from of [null, 'a/글.md', 'a/b/글.md']) {
      const path = links.resolve(target, from);
      if (path === null) continue;
      found += 1;
      expect([target, linkKeys.ofTarget(target)]).toEqual([target, linkKeys.ofPath(path)]);
    }
  }
  expect(found).toBeGreaterThan(200);
});
