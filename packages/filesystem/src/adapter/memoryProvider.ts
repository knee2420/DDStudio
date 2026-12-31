import { checkWritePreconditions, type WriteFileOptions } from '../core/conflictGuard';
import { FileSystemError } from '../core/errors';
import {
  baseName,
  canonicalPathKey,
  matchGlob,
  normalizeWorkspacePath,
  parentDir,
} from '../core/pathGuard';
import type {
  BinaryContent,
  DirEntry,
  FileContent,
  FileStat,
  FileSystemProvider,
  ListDirOptions,
} from '../core/providerRegistry';
import { decodeUtf8, encodeUtf8, sha256Hex } from '../core/sha256';
import { WatchBatcher, type FileSystemListener, type WatchEventSource } from '../core/watchBatcher';
import { WriteQueue } from '../core/writeQueue';

interface StoredNode {
  kind: 'file' | 'directory';
  path: string;
  data: Uint8Array;
  mtimeMs: number;
  version: string;
}

export interface MemoryProviderOptions {
  initialFiles?: Record<string, string | Uint8Array>;
  maxTextFileSizeBytes?: number;
  caseInsensitive?: boolean;
  debounceMs?: number;
}

export function createMemoryProvider(options: MemoryProviderOptions = {}): FileSystemProvider & {
  simulateExternalWrite: (path: string, content: string | Uint8Array) => Promise<void>;
} {
  const maxTextBytes = options.maxTextFileSizeBytes ?? 10 * 1024 * 1024;
  const caseInsensitive = options.caseInsensitive ?? false;
  const nodes = new Map<string, StoredNode>();
  const queue = new WriteQueue(caseInsensitive);
  const batcher = new WatchBatcher({ debounceMs: options.debounceMs ?? 0, caseInsensitive });

  const keyOf = (rel: string) => canonicalPathKey(rel, caseInsensitive);

  const ensureParentDirs = (rel: string) => {
    let dir = parentDir(rel);
    while (dir) {
      const k = keyOf(dir);
      const existing = nodes.get(k);
      if (existing?.kind === 'file') {
        throw new FileSystemError('IO_ERROR', `상위 경로가 파일입니다: ${dir}`, { path: dir });
      }
      if (!existing) {
        nodes.set(k, { kind: 'directory', path: dir, data: new Uint8Array(0), mtimeMs: Date.now(), version: '' });
      }
      dir = parentDir(dir);
    }
  };

  const putBytes = (
    rawPath: string,
    bytes: Uint8Array,
    opts: WriteFileOptions | undefined,
    source: WatchEventSource,
  ): FileStat => {
    const rel = normalizeWorkspacePath(rawPath);
    const k = keyOf(rel);
    const existing = nodes.get(k);
    if (existing?.kind === 'directory') {
      throw new FileSystemError('IO_ERROR', `디렉터리에 파일을 쓸 수 없습니다: ${rel}`, { path: rel });
    }
    checkWritePreconditions(Boolean(existing), existing?.version, rel, opts);
    ensureParentDirs(rel);
    const copy = new Uint8Array(bytes);
    const version = sha256Hex(copy);
    const mtimeMs = Date.now();
    nodes.set(k, { kind: 'file', path: rel, data: copy, mtimeMs, version });

    if (source === 'self') batcher.markSelfWrite(rel);
    batcher.pushRaw({ kind: existing ? 'change' : 'create', path: rel, source, timestamp: mtimeMs });

    return { path: rel, name: baseName(rel), kind: 'file', size: copy.byteLength, mtimeMs, version };
  };

  if (options.initialFiles) {
    for (const [p, v] of Object.entries(options.initialFiles)) {
      const bytes = typeof v === 'string' ? encodeUtf8(v) : v;
      putBytes(p, bytes, undefined, 'external');
    }
    batcher.flush();
  }

  return {
    driverName: 'memory',

    async readBytes(rawPath): Promise<BinaryContent> {
      const rel = normalizeWorkspacePath(rawPath);
      const node = nodes.get(keyOf(rel));
      if (!node || node.kind !== 'file') {
        throw new FileSystemError('NOT_FOUND', `파일을 찾을 수 없습니다: ${rel}`, { path: rel });
      }
      return { path: node.path, data: new Uint8Array(node.data), version: node.version, mtimeMs: node.mtimeMs, size: node.data.byteLength };
    },

    async readFile(rawPath): Promise<FileContent> {
      const rel = normalizeWorkspacePath(rawPath);
      const node = nodes.get(keyOf(rel));
      if (!node || node.kind !== 'file') {
        throw new FileSystemError('NOT_FOUND', `파일을 찾을 수 없습니다: ${rel}`, { path: rel });
      }
      if (node.data.byteLength > maxTextBytes) {
        throw new FileSystemError('FILE_TOO_LARGE', `텍스트 읽기 한도 초과: ${rel}`, { path: rel });
      }
      return { path: node.path, content: decodeUtf8(node.data), version: node.version, mtimeMs: node.mtimeMs, size: node.data.byteLength };
    },

    async writeFile(rawPath, content, opts) {
      const rel = normalizeWorkspacePath(rawPath);
      return queue.enqueue(rel, async () => putBytes(rel, encodeUtf8(content), opts, 'self'));
    },

    async writeBytes(rawPath, data, opts) {
      const rel = normalizeWorkspacePath(rawPath);
      return queue.enqueue(rel, async () => putBytes(rel, data, opts, 'self'));
    },

    async simulateExternalWrite(rawPath, content) {
      const rel = normalizeWorkspacePath(rawPath);
      await queue.enqueue(rel, async () => {
        const bytes = typeof content === 'string' ? encodeUtf8(content) : content;
        putBytes(rel, bytes, undefined, 'external');
      });
    },

    async find(rawPath) {
      const rel = normalizeWorkspacePath(rawPath);
      const node = nodes.get(keyOf(rel));
      return node?.path === rel && !rel.split('/').some((part) => part.startsWith('.')) ? { path: rel, name: baseName(rel), kind: node.kind } : null;
    },

    async listNames(dirPath, opts) {
      return (await this.listDir(dirPath, opts)).map(({ path, name, kind }) => ({ path, name, kind }));
    },

    async listDir(dirPath = '', opts: ListDirOptions = {}): Promise<DirEntry[]> {
      const rel = normalizeWorkspacePath(dirPath, { allowEmpty: true });
      if (rel) {
        const dirNode = nodes.get(keyOf(rel));
        if (!dirNode || dirNode.kind !== 'directory') {
          throw new FileSystemError('NOT_FOUND', `디렉터리를 찾을 수 없습니다: ${rel}`, { path: rel });
        }
      }
      const prefix = rel ? `${rel}/` : '';
      const entries: DirEntry[] = [];
      for (const node of nodes.values()) {
        if (prefix && !node.path.startsWith(prefix)) continue;
        if (!prefix && node.path === '') continue;
        const remainder = prefix ? node.path.slice(prefix.length) : node.path;
        if (!remainder) continue;
        if (!opts.recursive && remainder.includes('/')) continue;
        const seg = baseName(node.path);
        if (!opts.includeHidden && seg.startsWith('.')) continue;
        entries.push({ path: node.path, name: seg, kind: node.kind, size: node.data.byteLength, mtimeMs: node.mtimeMs, birthtimeMs: node.mtimeMs });
      }
      return entries.sort((a, b) => a.path.localeCompare(b.path));
    },

    async stat(rawPath): Promise<FileStat> {
      const rel = normalizeWorkspacePath(rawPath, { allowEmpty: true });
      if (rel === '') {
        return { path: '', name: '', kind: 'directory', size: 0, mtimeMs: Date.now() };
      }
      const node = nodes.get(keyOf(rel));
      if (!node) throw new FileSystemError('NOT_FOUND', `대상을 찾을 수 없습니다: ${rel}`, { path: rel });
      return {
        path: node.path,
        name: baseName(node.path),
        kind: node.kind,
        size: node.data.byteLength,
        mtimeMs: node.mtimeMs,
        version: node.kind === 'file' ? node.version : undefined,
      };
    },

    async exists(rawPath) {
      const rel = normalizeWorkspacePath(rawPath, { allowEmpty: true });
      if (rel === '') return true;
      return nodes.has(keyOf(rel));
    },

    async mkdir(dirPath) {
      const rel = normalizeWorkspacePath(dirPath);
      const k = keyOf(rel);
      const existing = nodes.get(k);
      if (existing?.kind === 'file') {
        throw new FileSystemError('ALREADY_EXISTS', `동일 이름의 파일이 존재합니다: ${rel}`, { path: rel });
      }
      ensureParentDirs(rel);
      if (!existing) {
        nodes.set(k, { kind: 'directory', path: rel, data: new Uint8Array(0), mtimeMs: Date.now(), version: '' });
        batcher.pushRaw({ kind: 'create', path: rel, source: 'self' });
      }
    },

    async rename(oldRaw, newRaw) {
      const oldPath = normalizeWorkspacePath(oldRaw);
      const newPath = normalizeWorkspacePath(newRaw);
      await queue.enqueue([oldPath, newPath], async () => {
        const src = nodes.get(keyOf(oldPath));
        if (!src) throw new FileSystemError('NOT_FOUND', `이동할 대상을 찾을 수 없습니다: ${oldPath}`, { path: oldPath });
        if (newPath.startsWith(`${oldPath}/`)) {
          throw new FileSystemError('IO_ERROR', `폴더를 자기 안으로 옮길 수 없습니다: ${oldPath}`, { path: newPath });
        }
        // 대소문자만 바꾸는 이름은 같은 항목이므로 덮어쓰기가 아니다
        if (keyOf(newPath) !== keyOf(oldPath) && nodes.has(keyOf(newPath))) {
          throw new FileSystemError('ALREADY_EXISTS', `대상 경로가 이미 존재합니다: ${newPath}`, { path: newPath });
        }
        ensureParentDirs(newPath);
        nodes.delete(keyOf(oldPath));
        nodes.set(keyOf(newPath), { ...src, path: newPath, mtimeMs: Date.now() });
        if (src.kind === 'directory') {
          const oldPrefix = `${oldPath}/`;
          for (const [k, item] of [...nodes.entries()]) {
            if (item.path.startsWith(oldPrefix)) {
              const movedPath = `${newPath}/${item.path.slice(oldPrefix.length)}`;
              nodes.delete(k);
              nodes.set(keyOf(movedPath), { ...item, path: movedPath, mtimeMs: Date.now() });
            }
          }
        }
        batcher.markSelfWrite(newPath);
        batcher.pushRaw({ kind: 'rename', path: newPath, oldPath, source: 'self' });
      });
    },

    async copy(fromRaw, toRaw) {
      const fromPath = normalizeWorkspacePath(fromRaw);
      const toPath = normalizeWorkspacePath(toRaw);
      const src = nodes.get(keyOf(fromPath));
      if (!src || src.kind !== 'file') {
        throw new FileSystemError('NOT_FOUND', `복사할 파일을 찾을 수 없습니다: ${fromPath}`, { path: fromPath });
      }
      await queue.enqueue([fromPath, toPath], async () => {
        putBytes(toPath, src.data, undefined, 'self');
      });
    },

    async moveToTrash(rawPath) {
      const rel = normalizeWorkspacePath(rawPath);
      await queue.enqueue(rel, async () => {
        const k = keyOf(rel);
        const target = nodes.get(k);
        if (!target) throw new FileSystemError('NOT_FOUND', `삭제할 대상을 찾을 수 없습니다: ${rel}`, { path: rel });
        nodes.delete(k);
        if (target.kind === 'directory') {
          const prefix = `${rel}/`;
          for (const [ck, item] of [...nodes.entries()]) {
            if (item.path.startsWith(prefix)) nodes.delete(ck);
          }
        }
        batcher.markSelfWrite(rel);
        batcher.pushRaw({ kind: 'delete', path: rel, source: 'self' });
      });
    },

    async glob(patterns) {
      const list = Array.isArray(patterns) ? patterns : [patterns];
      const files = [...nodes.values()].filter((n) => n.kind === 'file').map((n) => n.path);
      return files.filter((f) => list.some((p) => matchGlob(p, f))).sort();
    },

    watch(pattern, listener) {
      return batcher.subscribe((events) => {
        const filtered = pattern ? events.filter((e) => matchGlob(pattern, e.path)) : events;
        if (filtered.length > 0) listener(filtered);
      });
    },

    async dispose() {
      await queue.drain();
      batcher.dispose();
    },
  };
}
