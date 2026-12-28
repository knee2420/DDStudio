import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createMemoryProvider, type FileSystemEvent, type FileSystemProvider } from '../src/index';
import { createLocalLightProvider } from '../src/node';

const tempDirs: string[] = [];

async function runParityContract(provider: FileSystemProvider) {
  const s1 = await provider.writeFile('docs/parity.md', 'content-1', { createOnly: true });
  const r1 = await provider.readFile('docs/parity.md');
  expect(r1.version).toBe(s1.version);

  const errNotFound = await provider.readFile('missing.md').catch((e: unknown) => e);
  expect(errNotFound).toMatchObject({ code: 'NOT_FOUND' });

  const errAlready = await provider.writeFile('docs/parity.md', 'x', { createOnly: true }).catch((e: unknown) => e);
  expect(errAlready).toMatchObject({ code: 'ALREADY_EXISTS' });

  const errConflict = await provider.writeFile('docs/parity.md', 'x', { expectedVersion: 'bad' }).catch((e: unknown) => e);
  expect(errConflict).toMatchObject({ code: 'CONFLICT' });

  return r1.version;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    await fs.rm(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Provider Parity & Observer classification', () => {
  it('MemoryProvider and LocalLightProvider satisfy identical contract and SHA-256 hash', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ddstudio-parity-'));
    tempDirs.push(dir);
    const mem = createMemoryProvider();
    const local = await createLocalLightProvider({ rootDir: dir });
    try {
      const vMem = await runParityContract(mem);
      const vLocal = await runParityContract(local);
      expect(vMem).toBe(vLocal);
    } finally {
      await mem.dispose();
      await local.dispose();
    }
  });

  it('distinguishes self writes vs external writes in Observer', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ddstudio-watch-'));
    tempDirs.push(dir);
    const local = await createLocalLightProvider({ rootDir: dir, debounceMs: 30 });
    const seen: FileSystemEvent[] = [];
    const unsub = local.watch(null, (ev) => seen.push(...ev));
    try {
      // chokidar ready settle window
      await new Promise((r) => setTimeout(r, 120));
      await local.writeFile('self.md', 'by-provider');
      await new Promise((r) => setTimeout(r, 200));
      const selfEv = seen.find((e) => e.path === 'self.md');
      if (selfEv) expect(selfEv.source).toBe('self');

      await fs.writeFile(path.join(dir, 'external.md'), 'by-outside', 'utf8');
      await new Promise((r) => setTimeout(r, 350));
      const extEv = seen.find((e) => e.path === 'external.md');
      expect(extEv).toBeDefined();
      expect(extEv?.source).toBe('external');
    } finally {
      unsub();
      await local.dispose();
    }
  });
});

describe('rename은 두 provider에서 같게 동작한다', () => {
  async function runRenameContract(provider: FileSystemProvider) {
    await provider.writeFile('a.md', 'A');
    await provider.writeFile('b.md', 'B');
    await provider.writeFile('dir/c.md', 'C');
    await expect(provider.rename('a.md', 'b.md')).rejects.toMatchObject({ code: 'ALREADY_EXISTS' });
    await expect(provider.rename('a.md', 'dir')).rejects.toMatchObject({ code: 'ALREADY_EXISTS' });
    expect((await provider.readFile('b.md')).content).toBe('B');
    await expect(provider.rename('missing.md', 'x.md')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    // 대소문자만 바꾸는 것은 덮어쓰기가 아니다
    await provider.rename('a.md', 'A.md');
    expect((await provider.listDir()).map((entry) => entry.name)).toContain('A.md');
    expect(await provider.find('A.md')).toMatchObject({ kind: 'file' });
    expect(await provider.find('a.md')).toBeNull();
    await expect(provider.rename('dir', 'dir/inner')).rejects.toBeInstanceOf(Error);
    expect((await provider.readFile('dir/c.md')).content).toBe('C');
  }

  it('있는 파일을 덮어쓰지 않는다', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ddstudio-rename-'));
    tempDirs.push(dir);
    const providers = [createMemoryProvider({ caseInsensitive: true }), await createLocalLightProvider({ rootDir: dir })];
    for (const provider of providers) {
      try {
        await runRenameContract(provider).catch((error: unknown) => {
          throw new Error(`${provider.driverName}: ${(error as Error).message}`);
        });
      } finally {
        await provider.dispose();
      }
    }
  });

  it('저장하는 동안 생기는 임시 파일을 목록과 알림에 보이지 않는다', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ddstudio-temp-'));
    tempDirs.push(dir);
    const local = await createLocalLightProvider({ rootDir: dir, debounceMs: 10 });
    const seen = new Set<string>();
    const stop = local.watch(null, (events) => events.forEach((event) => seen.add(event.path)));
    try {
      await new Promise((resolve) => setTimeout(resolve, 150));
      for (let i = 0; i < 40; i += 1) {
        const [, entries] = await Promise.all([local.writeFile('a.md', 'x'.repeat(200_000) + i), local.listDir()]);
        for (const entry of entries) seen.add(entry.path);
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect([...seen]).toEqual(['a.md']);
    } finally {
      stop();
      await local.dispose();
    }
  }, 30_000);
});
