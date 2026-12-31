import { watch as chokidarWatch, type FSWatcher } from 'chokidar';
import ignoreFactory from 'ignore';
import { randomBytes } from 'node:crypto';
import { realpath, type Stats } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { glob as tinyglob } from 'tinyglobby';
import trash from 'trash';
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
  NamedEntry,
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

/** 한꺼번에 읽는 개수. 파일을 너무 많이 열어 실패하지 않게 한다 */
const MAX_PARALLEL = 32;
const byName = new Intl.Collator();
/** 디스크에 적힌 대소문자 그대로 돌려준다 */
const realpathNative = promisify(realpath.native);

function createLimiter(max: number): <T>(work: () => Promise<T>) => Promise<T> {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async (work) => {
    if (running >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    else running += 1;
    try {
      return await work();
    } finally {
      // 자리를 다음 것에 바로 넘긴다
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}

const statIfExists = (abs: string): Promise<Stats | null> =>
  fs.stat(abs).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return null;
    throw err;
  });

/** 저장하는 동안만 있는 파일의 이름. 도중에 꺼지면 남으므로, 우리가 만든 것임을 이름으로 알 수 있어야 한다 */
const TEMP_NAME = /^\.~.+\.tmp-[0-9a-f]{12}$/;
/** 이보다 오래된 임시 파일은 쓰다가 꺼진 것이다 */
const TEMP_MAX_AGE_MS = 60_000;

/** 옆에 다 쓴 뒤 이름을 바꾼다. 도중에 꺼져도 앞의 내용이 그대로 남는다 */
async function writeFileAtomic(abs: string, data: Uint8Array): Promise<void> {
  // 링크면 가리키는 파일을 고친다
  const target = await fs.realpath(abs).catch(() => abs);
  const temp = path.join(path.dirname(target), `.~${path.basename(target).slice(0, 80)}.tmp-${randomBytes(6).toString('hex')}`);
  const mode = (await statIfExists(target))?.mode;
  try {
    const file = await fs.open(temp, 'wx', mode);
    try {
      await file.writeFile(data);
      await file.sync();
    } finally {
      await file.close();
    }
    await retryOnWindowsLock(() => fs.rename(temp, target));
  } catch (err) {
    await fs.rm(temp, { force: true }).catch(() => undefined);
    throw err;
  }
}

async function removeOldTemp(abs: string): Promise<void> {
  const st = await statIfExists(abs);
  if (st && Date.now() - st.mtimeMs > TEMP_MAX_AGE_MS) await fs.rm(abs, { force: true });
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
      if (!rel || rel.startsWith('..') || TEMP_NAME.test(baseName(rel))) return;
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
        await writeFileAtomic(abs, data);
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

  const isHidden = (rel: string) => rel.split('/').some((part) => part.startsWith('.'));
  const isLeftOut = (rel: string, kind: NamedEntry['kind']) => TEMP_NAME.test(baseName(rel)) || ig.ignores(kind === 'directory' ? `${rel}/` : rel);

  /** 뺄 것은 이름만 보고 먼저 거르고, 폴더는 여러 개를 함께 읽는다. 차례로 하나씩 물으면 큰 폴더에서 몇 초가 걸린다 */
  const listEntries = async (dirPath: string, opts: ListDirOptions): Promise<NamedEntry[]> => {
    const { rel, abs } = await resolveSafePath(rootReal, dirPath, true);
    const limited = createLimiter(MAX_PARALLEL);
    const walk = async (curAbs: string, curRel: string): Promise<NamedEntry[]> => {
      const read = await limited(() => fs.readdir(curAbs, { withFileTypes: true })).catch((err: NodeJS.ErrnoException) => {
        // 읽는 사이에 지워진 안쪽 폴더 하나 때문에 전체를 실패로 만들지 않는다
        if (err.code === 'ENOENT' && curRel !== rel) return [];
        throw err;
      });
      const nested = await Promise.all(
        read.map(async (item): Promise<NamedEntry[]> => {
          if (TEMP_NAME.test(item.name)) {
            void limited(() => removeOldTemp(path.join(curAbs, item.name))).catch(() => undefined);
            return [];
          }
          if (!opts.includeHidden && item.name.startsWith('.')) return [];
          const itemRel = curRel ? `${curRel}/${item.name}` : item.name;
          const kind = item.isDirectory() ? 'directory' : 'file';
          if (isLeftOut(itemRel, kind)) return [];
          const itemAbs = path.join(curAbs, item.name);
          // 끊어진 링크는 없는 것이다
          if (item.isSymbolicLink() && !(await limited(() => statIfExists(itemAbs)))) return [];
          const entry: NamedEntry = { path: itemRel, name: item.name, kind };
          return opts.recursive && kind === 'directory' ? [entry, ...(await walk(itemAbs, itemRel))] : [entry];
        }),
      );
      return nested.flat();
    };
    try {
      return (await walk(abs, rel)).sort((a, b) => byName.compare(a.path, b.path));
    } catch (err) {
      throw mapNodeError(err, rel);
    }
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

    async listNames(dirPath = '', opts: ListDirOptions = {}): Promise<NamedEntry[]> {
      return listEntries(dirPath, opts);
    },

    async find(rawPath): Promise<NamedEntry | null> {
      const { rel, abs } = await resolveSafePath(rootReal, rawPath);
      const name = baseName(rel);
      if (isHidden(rel)) return null;
      try {
        const st = await fs.lstat(abs);
        const kind = st.isDirectory() ? 'directory' : 'file';
        if (isLeftOut(rel, kind)) return null;
        if (st.isSymbolicLink()) return (await statIfExists(abs)) && { path: rel, name, kind };
        // 윈도우와 맥은 대소문자가 달라도 찾아 준다. 같은 파일이 두 이름으로 열리지 않게 실제 이름과 맞춰 본다
        return path.basename(await realpathNative(abs)) === name ? { path: rel, name, kind } : null;
      } catch (err) {
        const { code } = err as NodeJS.ErrnoException;
        if (code === 'ENOENT' || code === 'ENOTDIR') return null;
        throw mapNodeError(err, rel);
      }
    },

    async listDir(dirPath = '', opts: ListDirOptions = {}): Promise<DirEntry[]> {
      const entries = await listEntries(dirPath, opts);
      const limited = createLimiter(MAX_PARALLEL);
      try {
        const found = await Promise.all(
          entries.map((entry) =>
            limited(async (): Promise<DirEntry | null> => {
              const st = await statIfExists(path.join(rootReal, entry.path));
              return st && { ...entry, size: st.size, mtimeMs: st.mtimeMs, birthtimeMs: st.birthtimeMs || st.mtimeMs };
            }),
          ),
        );
        return found.filter((entry) => entry !== null);
      } catch (err) {
        throw mapNodeError(err, dirPath);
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
      await queue.enqueue(rel, async () => {
        try {
          await fs.mkdir(abs, { recursive: true });
        } catch (err) {
          throw mapNodeError(err, rel);
        }
      });
    },

    async rename(oldRaw, newRaw) {
      const from = await resolveSafePath(rootReal, oldRaw);
      const to = await resolveSafePath(rootReal, newRaw);
      await queue.enqueue([from.rel, to.rel], async () => {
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
      await queue.enqueue([from.rel, to.rel], async () => {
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
