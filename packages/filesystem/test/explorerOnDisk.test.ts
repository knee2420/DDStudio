import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createTreeStore } from 'navigator';
import { createFileTreeProvider } from 'navigator/files';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { FileSystemProvider } from '../src/index';
import { createLocalLightProvider } from '../src/node';

// 탐색기 코어 → 로컬 provider → 실제 폴더까지 이어서 검사한다
let dir: string;
let files: FileSystemProvider;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ddstudio-explorer-'));
  await fs.mkdir(path.join(dir, 'docs'));
  await fs.writeFile(path.join(dir, 'docs', 'a.md'), 'A');
  await fs.writeFile(path.join(dir, 'b.md'), 'B');
  files = await createLocalLightProvider({ rootDir: dir, debounceMs: 20 });
});
afterEach(async () => {
  await files.dispose();
  await fs.rm(dir, { recursive: true, force: true });
});

const until = (check: () => void) => vi.waitFor(check, { timeout: 5000 });

it('다른 프로그램이 만들고 지운 것이 트리에 반영된다', async () => {
  const store = createTreeStore(createFileTreeProvider(files), { expanded: ['docs'] });
  const stop = store.connect();
  await until(() => expect([...store.getState().items.keys()].sort()).toEqual(['b.md', 'docs', 'docs/a.md']));
  await new Promise((resolve) => setTimeout(resolve, 200));

  await fs.mkdir(path.join(dir, '새 폴더'));
  await fs.writeFile(path.join(dir, 'docs', 'c.md'), 'C');
  await fs.rm(path.join(dir, 'b.md'));
  await until(() => expect([...store.getState().items.keys()].sort()).toEqual(['docs', 'docs/a.md', 'docs/c.md', '새 폴더']));
  expect(store.getState().expanded).toEqual(['docs']);
  stop();
});

it('폴더를 바꾸고 옮긴 결과가 디스크에 남고, 겹치면 아무것도 덮어쓰지 않는다', async () => {
  const store = createTreeStore(createFileTreeProvider(files), { expanded: ['docs'] });
  const stop = store.connect();
  await until(() => expect(store.getState().items.has('docs/a.md')).toBe(true));

  expect(await store.rename('docs', '문서')).toBe(true);
  expect(await store.move(['b.md'], '문서')).toBe(true);
  expect(await fs.readFile(path.join(dir, '문서', 'b.md'), 'utf8')).toBe('B');
  await until(() => expect(store.getState().folders.get('문서')?.children).toEqual(['문서/a.md', '문서/b.md']));

  await fs.writeFile(path.join(dir, 'a.md'), '맨 위의 a');
  store.refresh([null]);
  await until(() => expect(store.getState().items.has('a.md')).toBe(true));
  expect(await store.move(['a.md'], '문서')).toBe(false);
  expect(store.getState().problem).toMatch(/이미 존재/);
  expect(await fs.readFile(path.join(dir, '문서', 'a.md'), 'utf8')).toBe('A');
  stop();
});
