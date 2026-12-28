import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FileSystemError } from '../src/index';
import { createLocalLightProvider } from '../src/node';

const tempDirs: string[] = [];

async function makeTempWorkspace(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ddstudio-fs-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('LocalLightProvider real disk atomic, binary, conflict, and ignore behavior', () => {
  it('writes text and binary atomically, enforces createOnly and expectedVersion CONFLICT', async () => {
    const root = await makeTempWorkspace();
    const provider = await createLocalLightProvider({ rootDir: root });
    try {
      const s1 = await provider.writeFile('docs/note.md', 'hello v1', { createOnly: true });
      const read1 = await provider.readFile('docs/note.md');
      expect(read1.content).toBe('hello v1');
      expect(read1.version).toBe(s1.version);

      await expect(provider.writeFile('docs/note.md', 'overwrite', { createOnly: true })).rejects.toMatchObject({
        code: 'ALREADY_EXISTS',
      });

      const s2 = await provider.writeFile('docs/note.md', 'hello v2', { expectedVersion: read1.version });
      expect(s2.version).not.toBe(read1.version);

      await expect(provider.writeFile('docs/note.md', 'stale', { expectedVersion: read1.version })).rejects.toMatchObject({
        code: 'CONFLICT',
        currentVersion: s2.version,
      });

      const bin = new Uint8Array([0, 255, 42, 128, 7]);
      const binStat = await provider.writeBytes('assets/raw.bin', bin);
      const binRead = await provider.readBytes('assets/raw.bin');
      expect(Array.from(binRead.data)).toEqual(Array.from(bin));
      expect(binRead.version).toBe(binStat.version);
    } finally {
      await provider.dispose();
    }
  });

  it('파일이 많아도 빠짐없이 차례대로 읽고, 끊어진 링크와 읽는 사이에 지워진 것은 뺀다', async () => {
    const root = await makeTempWorkspace();
    const wanted: string[] = [];
    for (let folder = 0; folder < 40; folder += 1) {
      await fs.mkdir(path.join(root, `폴더${folder}`, '안'), { recursive: true });
      wanted.push(`폴더${folder}`, `폴더${folder}/안`);
      await Promise.all(Array.from({ length: 10 }, (_, index) => fs.writeFile(path.join(root, `폴더${folder}`, '안', `${index}.md`), 'x')));
      wanted.push(...Array.from({ length: 10 }, (_, index) => `폴더${folder}/안/${index}.md`));
    }
    await fs.mkdir(path.join(root, '없앨 것'));
    await fs.symlink(path.join(root, '없앨 것'), path.join(root, '끊어진 링크'), 'junction');
    await fs.rmdir(path.join(root, '없앨 것'));
    const provider = await createLocalLightProvider({ rootDir: root });
    try {
      const sorted = [...wanted].sort((a, b) => a.localeCompare(b));
      expect((await provider.listNames('', { recursive: true })).map((entry) => entry.path)).toEqual(sorted);
      expect((await provider.listDir('', { recursive: true })).map((entry) => entry.path)).toEqual(sorted);
      expect(await provider.listNames('폴더3')).toEqual([{ path: '폴더3/안', name: '안', kind: 'directory' }]);
      await expect(provider.listNames('없음')).rejects.toMatchObject({ code: 'NOT_FOUND' });
      const [names] = await Promise.all([provider.listNames('', { recursive: true }), fs.rm(path.join(root, '폴더7'), { recursive: true })]);
      expect(names.length).toBeGreaterThanOrEqual(wanted.length - 12);
    } finally {
      await provider.dispose();
    }
  });

  it('supports listDir, mkdir, rename, copy, glob with .gitignore, and maxTextFileSizeBytes', async () => {
    const root = await makeTempWorkspace();
    await fs.writeFile(path.join(root, '.gitignore'), 'ignored-dir/\n*.log\n', 'utf8');
    await fs.mkdir(path.join(root, 'ignored-dir'), { recursive: true });
    await fs.writeFile(path.join(root, 'ignored-dir', 'skip.md'), 'skip', 'utf8');
    await fs.writeFile(path.join(root, 'debug.log'), 'log', 'utf8');

    const provider = await createLocalLightProvider({ rootDir: root, maxTextFileSizeBytes: 10 });
    try {
      await provider.mkdir('sub/nested');
      await provider.writeFile('sub/nested/a.md', 'short');
      await provider.copy('sub/nested/a.md', 'sub/nested/b.md');
      await provider.rename('sub/nested/b.md', 'sub/nested/c.md');

      expect(await provider.exists('sub/nested/b.md')).toBe(false);
      expect(await provider.exists('sub/nested/c.md')).toBe(true);

      const files = await provider.glob('**/*.md');
      expect(files).toEqual(['sub/nested/a.md', 'sub/nested/c.md']);

      const entries = await provider.listDir('', { recursive: true });
      expect(entries.some((e) => e.path.includes('ignored-dir'))).toBe(false);
      expect(entries.some((e) => e.path === 'debug.log')).toBe(false);
      // 하나만 찾아도 목록에 보이는 것과 같다
      expect(await provider.find('sub/nested/a.md')).toEqual({ path: 'sub/nested/a.md', name: 'a.md', kind: 'file' });
      expect(await provider.find('sub')).toMatchObject({ kind: 'directory' });
      for (const absent of ['sub/nested/A.md', '없음.md', '없는 폴더/a.md', 'debug.log', 'ignored-dir/skip.md', '.gitignore']) expect(await provider.find(absent), absent).toBeNull();
      // 이름만 읽어도 항목은 같다
      expect(await provider.listNames('', { recursive: true })).toEqual(entries.map(({ path, name, kind }) => ({ path, name, kind })));
      expect(entries.find((e) => e.path === 'sub/nested/a.md')).toMatchObject({ kind: 'file', size: 5, mtimeMs: expect.any(Number) });

      await provider.writeFile('sub/large.md', '0123456789ABCDEF');
      await expect(provider.readFile('sub/large.md')).rejects.toMatchObject({ code: 'FILE_TOO_LARGE' });
    } finally {
      await provider.dispose();
    }
  });

  it('serializes concurrent writes safely and deletes via custom host moveToTrash', async () => {
    const root = await makeTempWorkspace();
    const trashed: string[] = [];
    const provider = await createLocalLightProvider({
      rootDir: root,
      host: {
        async moveToTrash(absPath) {
          trashed.push(absPath);
          await fs.rm(absPath, { force: true });
        },
      },
    });
    try {
      await Promise.all(
        Array.from({ length: 8 }, (_, i) => provider.writeFile('concurrent.txt', `turn-${i}`)),
      );
      const final = await provider.readFile('concurrent.txt');
      expect(final.content).toBe('turn-7');

      await provider.moveToTrash('concurrent.txt');
      expect(trashed).toHaveLength(1);
      expect(await provider.exists('concurrent.txt')).toBe(false);
    } finally {
      await provider.dispose();
    }
  });

  it('blocks symlink / junction escape out of workspace when possible', async () => {
    const root = await makeTempWorkspace();
    const outside = await makeTempWorkspace();
    await fs.writeFile(path.join(outside, 'secret.txt'), 'secret', 'utf8');
    const provider = await createLocalLightProvider({ rootDir: root });
    try {
      let linked = false;
      try {
        await fs.symlink(outside, path.join(root, 'link-out'), 'junction');
        linked = true;
      } catch {
        linked = false;
      }
      if (linked) {
        await expect(provider.readFile('link-out/secret.txt')).rejects.toBeInstanceOf(FileSystemError);
        await expect(provider.readFile('link-out/secret.txt')).rejects.toMatchObject({ code: 'OUT_OF_WORKSPACE' });
      }
    } finally {
      await provider.dispose();
    }
  });
});
