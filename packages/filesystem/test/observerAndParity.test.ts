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
