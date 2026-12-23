import { watch as chokidarWatch, type FSWatcher } from 'chokidar';
import ignoreFactory from 'ignore';
import fs from 'node:fs/promises';
import path from 'node:path';
import { glob as tinyglob } from 'tinyglobby';
import trash from 'trash';
import writeFileAtomic from 'write-file-atomic';
import { checkWritePreconditions, type WriteFileOptions } from '../core/conflictGuard';
import { FileSystemError } from '../core/errors';
import { baseName, matchGlob, normalizeWorkspacePath } from '../core/pathGuard';
import type {
  BinaryContent,
  DirEntry,
  FileContent,
  FileStat,
  FileSystemHost,
  FileSystemProvider,
  ListDirOptions,
} from '../core/providerRegistry';
import { decodeUtf8, encodeUtf8, sha256Hex } from '../core/sha256';
import { WatchBatcher, type FileSystemListener } from '../core/watchBatcher';
import { WriteQueue } from '../core/writeQueue';

export interface LocalLightProviderOptions {
  rootDir: string;
  host?: FileSystemHost;
  maxTextFileSizeBytes?: number;
  debounceMs?: number;
  extraIgnore?: string[];
}

function isWin32(): boolean {
  return process.platform === 'win32';
}

function toPosixRel(rootAbs: string, targetAbs: string): string {
  return path.relative(rootAbs, targetAbs).split(path.sep).join('/');
}

async function resolveSafePath(rootReal: string, rawRel: string, allowEmpty = false): Promise<{ rel: string; abs: string }> {
  const rel = normalizeWorkspacePath(rawRel, { allowEmpty });
  const abs = rel ? path.resolve(rootReal, ...rel.split('/')) : rootReal;

  // 존재하는 가장 가까운 상위 디렉터리까지 realpath를 확인해 심볼릭 링크 루트 탈출 방지
  let probe = abs;
  while (true) {
    try {
      const real = await fs.realpath(probe);
      const relativeFromRoot = path.relative(rootReal, real);
      if (relativeFromRoot.startsWith('..') || path.isAbsolute(relativeFromRoot)) {
        throw new FileSystemError('OUT_OF_WORKSPACE', `심볼릭 링크가 워크스페이스 바깥을 가리킵니다: ${rel}`, { path: rel });
      }
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        const parent = path.dirname(probe);
        if (parent === probe) break;
        probe = parent;
        continue;
      }
      if (err instanceof FileSystemError) throw err;
      throw mapNodeError(err, rel);
    }
  }
  return { rel, abs };
}

function mapNodeError(err: unknown, relPath: string): FileSystemError {
  if (err instanceof FileSystemError) return err;
  const e = err as NodeJS.ErrnoException;
  if (e?.code === 'ENOENT') return new FileSystemError('NOT_FOUND', `대상을 찾을 수 없습니다: ${relPath}`, { path: relPath, cause: err });
  if (e?.code === 'EEXIST') return new FileSystemError('ALREADY_EXISTS', `대상이 이미 존재합니다: ${relPath}`, { path: relPath, cause: err });
  if (e?.code === 'EACCES' || e?.code === 'EPERM') {
    return new FileSystemError('PERMISSION_DENIED', `접근 권한이 없거나 파일이 잠겨 있습니다: ${relPath}`, { path: relPath, cause: err });
  }
  if (e?.code === 'EBUSY') return new FileSystemError('LOCKED', `다른 프로세스가 파일을 사용 중입니다: ${relPath}`, { path: relPath, cause: err });
  return new FileSystemError('IO_ERROR', e?.message ?? `파일시스템 오류: ${relPath}`, { path: relPath, cause: err });
}

async function retryOnWindowsLock<T>(op: () => Promise<T>, attempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await op();
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if ((code === 'EPERM' || code === 'EBUSY') && i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 35 * (i + 1)));
        lastErr = err;
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export async function createLocalLightProvider(options: LocalLightProviderOptions): Promise<FileSystemProvider> {
  await fs.mkdir(options.rootDir, { recursive: true });
  const rootReal = await fs.realpath(options.rootDir);
  const maxTextBytes = options.maxTextFileSizeBytes ?? 10 * 1024 * 1024;
  const caseInsensitive = isWin32();

  const queue = new WriteQueue(caseInsensitive);
  const batcher = new WatchBatcher({ debounceMs: options.debounceMs ?? 60, caseInsensitive });

  const ig = ignoreFactory();
  ig.add(['.git', 'node_modules', ...(options.extraIgnore ?? [])]);
  try {
    const gitignore = await fs.readFile(path.join(rootReal, '.gitignore'), 'utf8');
    ig.add(gitignore);
  } catch {
    // .gitignore 없으면 기본 규칙만 유지
  }

  /** 원자적 저장이 잠깐 만드는 임시 파일. 목록과 변경 알림에서 뺀다. 알림은 저장이 끝난 뒤에도 올 수 있어 조금 더 기억한다 */
  const tempFiles = new Set<string>();
  const rememberTempFile = (abs: string) => {
    const rel = toPosixRel(rootReal, abs);
    tempFiles.add(rel);
    setTimeout(() => tempFiles.delete(rel), 10_000).unref();
  };

  let watcher: FSWatcher | null = null;
  let listenerCount = 0;

  const startWatcherIfNeeded = () => {
    if (watcher) return;
    watcher = chokidarWatch(rootReal, {
      ignoreInitial: true,
      ignored: (absPath: string, stats) => {
        const rel = toPosixRel(rootReal, absPath);
        if (!rel || rel === '.' || rel.startsWith('..')) return false;
        const target = stats?.isDirectory() ? `${rel}/` : rel;
        return ig.ignores(target) || ig.ignores(`${rel}/`);
      },
    });
    const emit = (kind: 'create' | 'change' | 'delete', absPath: string) => {
      const rel = toPosixRel(rootReal, absPath);
      if (!rel || rel.startsWith('..') || tempFiles.has(rel)) return;
      batcher.pushRaw({ kind, path: rel });
    };
    watcher.on('add', (p) => emit('create', p));
    watcher.on('addDir', (p) => emit('create', p));
    watcher.on('change', (p) => emit('change', p));
    watcher.on('unlink', (p) => emit('delete', p));
    watcher.on('unlinkDir', (p) => emit('delete', p));
  };

  const readCurrentVersion = async (abs: string): Promise<{ exists: boolean; version?: string; size?: number; mtimeMs?: number }> => {
    try {
      const st = await fs.stat(abs);
      if (!st.isFile()) return { exists: true };
      const buf = await fs.readFile(abs);
      return { exists: true, version: sha256Hex(buf), size: buf.byteLength, mtimeMs: st.mtimeMs };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { exists: false };
      throw err;
    }
  };

  const writeAtomicBytes = (rawPath: string, data: Uint8Array, opts?: WriteFileOptions): Promise<FileStat> => {
    const preRel = normalizeWorkspacePath(rawPath);
    return queue.enqueue(preRel, async () => {
      const { rel, abs } = await resolveSafePath(rootReal, preRel);
      try {
        const current = await readCurrentVersion(abs);
        checkWritePreconditions(current.exists, current.version, rel, opts);
        await fs.mkdir(path.dirname(abs), { recursive: true });
        batcher.markSelfWrite(rel);
        await retryOnWindowsLock(() => writeFileAtomic(abs, Buffer.from(data), { tmpfileCreated: rememberTempFile }));
        const st = await fs.stat(abs);
        const version = sha256Hex(data);
        return {
          path: rel,
          name: baseName(rel),
          kind: 'file',
          size: data.byteLength,
          mtimeMs: st.mtimeMs,
          version,
        };
      } catch (err) {
        throw mapNodeError(err, rel);
      }
    });
  };

  return {
    driverName: 'local-light',

    async readBytes(rawPath): Promise<BinaryContent> {
      const { rel, abs } = await resolveSafePath(rootReal, rawPath);
      try {
        const st = await fs.stat(abs);
        if (!st.isFile()) throw new FileSystemError('NOT_FOUND', `파일이 아닙니다: ${rel}`, { path: rel });
        const buf = await fs.readFile(abs);
        return { path: rel, data: new Uint8Array(buf), version: sha256Hex(buf), mtimeMs: st.mtimeMs, size: buf.byteLength };
      } catch (err) {
        throw mapNodeError(err, rel);
      }
    },

    async readFile(rawPath): Promise<FileContent> {
      const { rel, abs } = await resolveSafePath(rootReal, rawPath);
      try {
        const st = await fs.stat(abs);
        if (!st.isFile()) throw new FileSystemError('NOT_FOUND', `파일이 아닙니다: ${rel}`, { path: rel });
        if (st.size > maxTextBytes) {
          throw new FileSystemError('FILE_TOO_LARGE', `텍스트 읽기 한도(${maxTextBytes}B) 초과: ${rel}`, { path: rel });
        }
        const buf = await fs.readFile(abs);
        return { path: rel, content: decodeUtf8(buf), version: sha256Hex(buf), mtimeMs: st.mtimeMs, size: buf.byteLength };
      } catch (err) {
        throw mapNodeError(err, rel);
      }
    },

    async writeFile(rawPath, content, opts) {
      return writeAtomicBytes(rawPath, encodeUtf8(content), opts);
    },

    async writeBytes(rawPath, data, opts) {
      return writeAtomicBytes(rawPath, data, opts);
    },

    async listDir(dirPath = '', opts: ListDirOptions = {}): Promise<DirEntry[]> {
      const { rel, abs } = await resolveSafePath(rootReal, dirPath, true);
      const out: DirEntry[] = [];
      const walk = async (curAbs: string, curRel: string) => {
        const entries = await fs.readdir(curAbs, { withFileTypes: true });
        for (const entry of entries) {
          if (!opts.includeHidden && entry.name.startsWith('.')) continue;
          const entryRel = curRel ? `${curRel}/${entry.name}` : entry.name;
          const entryAbs = path.join(curAbs, entry.name);
          if (tempFiles.has(entryRel)) continue;
          // 읽는 사이에 지워진 항목이나 끊어진 링크 하나 때문에 폴더 전체를 실패로 만들지 않는다
          const st = await fs.stat(entryAbs).catch((err: NodeJS.ErrnoException) => {
            if (err.code === 'ENOENT') return null;
            throw err;
          });
          if (!st) continue;
          const kind = entry.isDirectory() ? 'directory' : 'file';
          const igTarget = kind === 'directory' ? `${entryRel}/` : entryRel;
          if (ig.ignores(igTarget)) continue;
          out.push({ path: entryRel, name: entry.name, kind, size: st.size, mtimeMs: st.mtimeMs });
          if (opts.recursive && kind === 'directory') {
            await walk(entryAbs, entryRel);
          }
        }
      };
      try {
        await walk(abs, rel);
        return out.sort((a, b) => a.path.localeCompare(b.path));
      } catch (err) {
        throw mapNodeError(err, rel);
      }
    },

    async stat(rawPath): Promise<FileStat> {
      const { rel, abs } = await resolveSafePath(rootReal, rawPath, true);
      try {
        const st = await fs.stat(abs);
        const kind = st.isDirectory() ? 'directory' : 'file';
        let version: string | undefined;
        if (kind === 'file' && st.size <= maxTextBytes) {
          const buf = await fs.readFile(abs);
          version = sha256Hex(buf);
        }
        return { path: rel, name: baseName(rel), kind, size: st.size, mtimeMs: st.mtimeMs, version };
      } catch (err) {
        throw mapNodeError(err, rel);
      }
    },

    async exists(rawPath) {
      const { abs } = await resolveSafePath(rootReal, rawPath, true);
      try {
        await fs.access(abs);
        return true;
      } catch {
        return false;
      }
    },

    async mkdir(dirPath) {
      const { rel, abs } = await resolveSafePath(rootReal, dirPath);
      try {
        await fs.mkdir(abs, { recursive: true });
      } catch (err) {
        throw mapNodeError(err, rel);
      }
    },

    async rename(oldRaw, newRaw) {
      const from = await resolveSafePath(rootReal, oldRaw);
      const to = await resolveSafePath(rootReal, newRaw);
      await queue.enqueue(to.rel, async () => {
        try {
          if (to.rel.startsWith(`${from.rel}/`)) {
            throw new FileSystemError('IO_ERROR', `폴더를 자기 안으로 옮길 수 없습니다: ${from.rel}`, { path: to.rel });
          }
          // fs.rename은 있는 파일을 말없이 덮어쓴다. 대소문자만 바꾸는 이름은 같은 파일이므로 허용한다
          const source = await fs.stat(from.abs, { bigint: true });
          const target = await fs.stat(to.abs, { bigint: true }).catch(() => null);
          if (target && !(target.ino === source.ino && target.dev === source.dev)) {
            throw new FileSystemError('ALREADY_EXISTS', `대상 경로가 이미 존재합니다: ${to.rel}`, { path: to.rel });
          }
          await fs.mkdir(path.dirname(to.abs), { recursive: true });
          batcher.markSelfWrite(to.rel);
          batcher.markSelfWrite(from.rel);
          await retryOnWindowsLock(() => fs.rename(from.abs, to.abs));
        } catch (err) {
          throw mapNodeError(err, to.rel);
        }
      });
    },

    async copy(fromRaw, toRaw) {
      const from = await resolveSafePath(rootReal, fromRaw);
      const to = await resolveSafePath(rootReal, toRaw);
      await queue.enqueue(to.rel, async () => {
        try {
          await fs.mkdir(path.dirname(to.abs), { recursive: true });
          batcher.markSelfWrite(to.rel);
          await fs.copyFile(from.abs, to.abs);
        } catch (err) {
          throw mapNodeError(err, to.rel);
        }
      });
    },

    async moveToTrash(rawPath) {
      const { rel, abs } = await resolveSafePath(rootReal, rawPath);
      await queue.enqueue(rel, async () => {
        try {
          await fs.access(abs);
          batcher.markSelfWrite(rel);
          if (options.host?.moveToTrash) {
            await options.host.moveToTrash(abs);
          } else {
            await trash([abs]);
          }
        } catch (err) {
          throw mapNodeError(err, rel);
        }
      });
    },

    async glob(patterns) {
      const list = Array.isArray(patterns) ? patterns : [patterns];
      const found = await tinyglob(list, { cwd: rootReal, onlyFiles: true });
      return found
        .map((p) => p.split(path.sep).join('/'))
        .filter((p) => !ig.ignores(p))
        .sort();
    },

    watch(pattern: string | null, listener: FileSystemListener) {
      listenerCount++;
      startWatcherIfNeeded();
      const unsub = batcher.subscribe((events) => {
        const filtered = pattern ? events.filter((e) => matchGlob(pattern, e.path)) : events;
        if (filtered.length > 0) listener(filtered);
      });
      return () => {
        unsub();
        listenerCount = Math.max(0, listenerCount - 1);
      };
    },

    async dispose() {
      await queue.drain();
      batcher.dispose();
      if (watcher) {
        await watcher.close();
        watcher = null;
      }
      void listenerCount;
    },
  };
}
