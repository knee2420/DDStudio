import { expect, it, vi } from 'vitest';
import { createFileOpenProvider, createFileSearchProvider, createFileTreeProvider, moveIds, type FilePort } from '../src/files';
import { createTreeStore } from '../src/index';
import { findTreeProviderProblems } from '../src/testkit/index';

const signal = new AbortController().signal;

function fakeFiles(initial: Record<string, string>) {
  const files = new Map(Object.entries(initial));
  const listeners = new Set<Parameters<FilePort['watch']>[1]>();
  const emit = (event: { path: string; oldPath?: string }) => listeners.forEach((listener) => listener([event]));
  const port: FilePort = {
    async listDir(dir = '', { recursive = false } = {}) {
      const found = new Map<string, 'file' | 'directory'>();
      for (const path of files.keys()) {
        const parts = path.split('/');
        parts.forEach((_, i) => found.set(parts.slice(0, i + 1).join('/'), i === parts.length - 1 ? 'file' : 'directory'));
      }
      const start = dir ? `${dir}/` : '';
      return [...found]
        .filter(([path]) => path.startsWith(start) && (recursive || !path.slice(start.length).includes('/')))
        .map(([path, kind]) => ({ path, kind, name: path.split('/').at(-1)! }));
    },
    async readFile(path) {
      const content = files.get(path);
      if (content === undefined) throw new Error('NOT_FOUND');
      return { content };
    },
    async rename(from, to) {
      const map = moveIds([{ from, to }]);
      const next = [...files].map(([path, content]) => [map(path), content] as const);
      files.clear();
      for (const [path, content] of next) files.set(path, content);
      emit({ path: to, oldPath: from });
    },
    watch(_pattern, listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  return { port, write: (path: string, content = '') => (files.set(path, content), emit({ path })) };
}

it('폴더를 먼저, 숫자는 크기대로 보여 준다', async () => {
  const provider = createFileTreeProvider(fakeFiles({ '10장.md': '', '2장.md': '', 'z/a.md': '' }).port);
  expect((await provider.getChildren(null, signal)).map((item) => item.label)).toEqual(['z', '2장.md', '10장.md']);
  expect(await findTreeProviderProblems(provider)).toEqual([]);
});

it('폴더 이름을 바꿔도 안쪽 펼침과 선택이 이어진다', async () => {
  const { port } = fakeFiles({ 'a/b/c.md': '' });
  const store = createTreeStore(createFileTreeProvider(port), { expanded: ['a', 'a/b'], selected: ['a/b/c.md'] });
  store.connect();
  await vi.waitFor(() => expect(store.getState().items.has('a/b/c.md')).toBe(true));
  expect(await store.rename('a', 'x')).toBe(true);
  await vi.waitFor(() => expect(store.getState().items.has('x/b/c.md')).toBe(true));
  expect(store.getState()).toMatchObject({ expanded: ['x', 'x/b'], selected: ['x/b/c.md'] });
  expect([...store.getState().items.keys()].filter((id) => id.startsWith('a'))).toEqual([]);
});

it('새 폴더 안의 파일만 알려 와도 폴더가 나타난다', async () => {
  const { port, write } = fakeFiles({ 'a.md': '' });
  const store = createTreeStore(createFileTreeProvider(port));
  store.connect();
  await vi.waitFor(() => expect(store.getState().items.has('a.md')).toBe(true));
  write('새 폴더/안쪽/b.md');
  await vi.waitFor(() => expect(store.getState().items.has('새 폴더')).toBe(true));
});

it('여러 개를 옮기면, 한 번에 옮길 수 있는 쪽에는 한 번만 맡긴다', async () => {
  const { port } = fakeFiles({ 'a.md': '', 'b.md': '', 'x/c.md': '' });
  const renameAll = vi.fn(async (moves: readonly { from: string; to: string }[]) => {
    for (const { from, to } of moves) await port.rename(from, to);
  });
  const store = createTreeStore(createFileTreeProvider({ ...port, renameAll }));
  store.connect();
  await vi.waitFor(() => expect(store.getState().items.has('b.md')).toBe(true));
  expect(await store.move(['a.md', 'b.md'], 'x')).toBe(true);
  expect(renameAll.mock.calls).toEqual([[[{ from: 'a.md', to: 'x/a.md' }, { from: 'b.md', to: 'x/b.md' }]]]);
});

it('쓸 수 없는 이름과 겹치는 이름을 막는다', async () => {
  const provider = createFileTreeProvider(fakeFiles({ 'a.md': '', 'B.md': '' }).port);
  await provider.getChildren(null, signal);
  for (const bad of ['', 'a/b', 'a:b', 'CON', 'nul.txt', '끝.']) expect(provider.validateName!('a.md', bad), bad).toBeTruthy();
  expect(provider.validateName!('a.md', 'b.md')).toBe('같은 이름이 이미 있습니다');
  expect(provider.validateName!('a.md', 'A.md')).toBeNull();
});

it('이름으로 열고 내용으로 찾는다', async () => {
  const { port } = fakeFiles({ 'a/회의.md': '첫 줄\n출시 일정', 'b.png': '출시', 'c.txt': '출시 출시' });
  const open = vi.fn();
  const palette = createFileOpenProvider(port, { open });
  const [first] = await palette.getItems('회의', signal);
  await palette.run(first!);
  expect(open).toHaveBeenCalledWith('a/회의.md');

  const search = createFileSearchProvider(port, { maxMatches: 1 });
  expect(await search.search({ text: '출시', caseSensitive: false }, signal)).toMatchObject({ truncated: true, groups: [{ id: 'a/회의.md', matches: [{ line: 2 }] }] });
});
