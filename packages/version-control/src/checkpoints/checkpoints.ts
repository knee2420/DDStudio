import type { FormatRegistry } from '../contract/format';
import { summaryOf } from '../contract/summary';
import type { Annotation, AuthorType, Checkpoint, CheckpointStorage, CheckpointSummary, DiffTools, FileContent, FileMeta, FileOperation, WorkspaceFile } from '../contract/types';
import { sameContent } from '../lib/content';
import { eachInParallel } from '../lib/parallel';
import { normalizePath } from '../lib/paths';
import { createReviewSession, type ReviewOptions, type ReviewSession } from '../review/reviewSession';
import { compareFiles } from './fileChanges';

export interface CreateCheckpointOptions {
  label: string;
  authorType?: AuthorType;
  authorId?: string;
  agentRunId?: string;
  /** 이번에 바뀐 파일 모두에 적을 이유 */
  reason?: string;
  /** 파일이나 문단마다 따로 적은 이유. 위의 이유보다 먼저 본다 */
  annotations?: readonly Annotation[];
  /** 무엇에서 달라진 것으로 적을지. 비우면 마지막, null이면 앞이 없는 첫 번째 */
  parentId?: string | null;
}

/** 지문만 있을 때 내용을 가져오는 방법. 없으면 null */
export type ReadContent = (path: string) => Promise<FileContent | null>;

export interface Checkpoints {
  /** 파일 전체의 지금 모습을 남긴다. 이미 있는 내용은 다시 저장하지 않는다 */
  create(files: readonly WorkspaceFile[], options: CreateCheckpointOptions): Promise<Checkpoint>;
  /** create와 같지만 지문을 받아, 저장소에 없는 내용만 읽는다 */
  createFrom(files: Iterable<FileMeta>, read: ReadContent, options: CreateCheckpointOptions): Promise<Checkpoint>;
  /** 체크포인트는 만들지 않고 내용만 미리 담아 둔다. 첫 체크포인트를 기다리지 않게 한다 */
  storeContents(files: Iterable<FileMeta>, read: ReadContent, signal?: AbortSignal): Promise<void>;
  /** 오래된 순서 */
  list(): Promise<Checkpoint[]>;
  /** list와 같지만 파일 목록 없이 가볍다 */
  summaries(): Promise<CheckpointSummary[]>;
  get(id: string): Promise<Checkpoint>;
  /** 그 시점의 내용. paths를 주면 그 파일만 */
  files(id: string, paths?: readonly string[]): Promise<WorkspaceFile[]>;
  /** 그 체크포인트와 똑같은 모습인지 */
  isSame(id: string, files: readonly FileMeta[]): Promise<boolean>;
  /** 뒤가 id면 두 시점의 비교, 파일 목록이면 지금과의 비교 */
  review(beforeId: string, after: string | readonly WorkspaceFile[], options?: ReviewOptions): Promise<ReviewSession>;
  /** 그 시점으로 돌아가려면 할 일. paths를 주면 그 파일만 */
  restoreOperations(id: string, current: readonly WorkspaceFile[], paths?: readonly string[]): Promise<FileOperation[]>;
  /** 최근 것만 남기고 지운다. 남은 체크포인트가 쓰지 않는 내용도 지운다. 지운 id를 돌려준다 */
  prune(keepLatest: number): Promise<string[]>;
}

const bytesOf = (content: FileContent) => (typeof content === 'string' ? new TextEncoder().encode(content) : content);

export function metaOf(path: string, content: FileContent, tools: DiffTools): FileMeta {
  const bytes = bytesOf(content);
  return { path, kind: typeof content === 'string' ? 'text' : 'binary', hash: tools.hash(bytes), size: bytes.length };
}

export function createCheckpoints(storage: CheckpointStorage, formats: FormatRegistry, tools: DiffTools): Checkpoints {
  // 저장과 정리가 겹치면 방금 저장한 내용이 지워질 수 있어 차례로 한다
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const result = queue.then(work);
    queue = result.catch(() => undefined);
    return result;
  };

  const summaries = async () => (storage.summaries ? storage.summaries() : (await storage.list()).map(summaryOf));
  const get = async (id: string) => {
    const found = storage.get ? await storage.get(id) : (await storage.list()).find((checkpoint) => checkpoint.id === id);
    if (!found) throw new Error(`체크포인트가 없습니다: ${id}`);
    return found;
  };
  const readSaved = async (meta: FileMeta): Promise<WorkspaceFile> => {
    const bytes = await storage.readContent(meta.hash);
    if (!bytes) throw new Error(`체크포인트에 저장된 내용이 없습니다: ${meta.path}`);
    if (tools.hash(bytes) !== meta.hash) throw new Error(`체크포인트에 저장된 내용이 손상되었습니다: ${meta.path}`);
    return { path: meta.path, content: meta.kind === 'text' ? new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes) : bytes };
  };
  const files = async (id: string, paths?: readonly string[]) => {
    const saved = (await get(id)).files;
    return Promise.all((paths ? paths.flatMap((path) => saved[path] ?? []) : Object.values(saved)).map(readSaved));
  };

  /** 저장소에 없는 내용만 읽어 담고, 담은 그대로의 지문을 돌려준다. 그사이 지워진 파일은 빠진다 */
  const store = async (given: Iterable<FileMeta>, read: ReadContent, signal?: AbortSignal): Promise<Checkpoint['files']> => {
    // 내용이 같은 파일을 함께 쓰면 서로 부딪힌다
    const groups = new Map<string, FileMeta[]>();
    const order: string[] = [];
    for (const file of given) {
      const meta = { ...file, path: normalizePath(file.path) };
      order.push(meta.path);
      groups.set(meta.hash, [...(groups.get(meta.hash) ?? []), meta]);
    }
    const saved = new Map<string, FileMeta>();
    await eachInParallel(groups.values(), async (group) => {
      for (const meta of group) {
        signal?.throwIfAborted();
        if (await storage.hasContent(meta.hash)) {
          saved.set(meta.path, meta);
          continue;
        }
        const content = await read(meta.path);
        if (content === null) continue;
        // 지문을 뜬 뒤에 고쳐졌을 수 있어, 읽은 내용으로 다시 뜬다
        const actual = metaOf(meta.path, content, tools);
        await storage.writeContent(actual.hash, bytesOf(content));
        saved.set(meta.path, actual);
      }
    });
    return Object.fromEntries(order.flatMap((path) => (saved.has(path) ? [[path, saved.get(path)!]] : [])));
  };

  const createFrom: Checkpoints['createFrom'] = (given, read, options) =>
    inTurn(async () => {
      const existing = await summaries();
      const parentId = options.parentId === undefined ? existing.at(-1)?.id : (options.parentId ?? undefined);
      const previous = parentId === undefined ? undefined : await get(parentId);
      const manifest = await store(given, read);
      const annotations = [...(options.annotations ?? [])];
      if (options.reason) {
        const explained = new Set(annotations.filter((note) => note.anchor === undefined).map((note) => note.path));
        const paths = new Set([...Object.keys(manifest), ...Object.keys(previous?.files ?? {})]);
        for (const path of paths) if (manifest[path]?.hash !== previous?.files[path]?.hash && !explained.has(path)) annotations.push({ path, reason: options.reason });
      }
      const last = Math.max(0, ...existing.map(({ id }) => Number(/^cp-(\d+)$/.exec(id)?.[1] ?? 0)));
      const { label, authorType = 'human', authorId, agentRunId } = options;
      const changes = previous ? (await compareFiles(previous.files, manifest, (metas) => Promise.all(metas.map(readSaved)))).changes : null;
      const checkpoint: Checkpoint = { id: `cp-${String(last + 1).padStart(4, '0')}`, label, parentId, authorType, authorId, agentRunId, createdAt: Date.now(), files: manifest, annotations, changes };
      await storage.save(checkpoint);
      return checkpoint;
    });

  return {
    get,
    files,
    createFrom,
    storeContents: (given, read, signal) => inTurn(async () => void (await store(given, read, signal))),
    list: () => storage.list(),
    summaries,

    async isSame(id, given) {
      const saved = (await get(id)).files;
      return Object.keys(saved).length === given.length && given.every(({ path, hash }) => saved[path]?.hash === hash);
    },

    create(given, options) {
      const contents = new Map(given.map((file) => [normalizePath(file.path), file.content]));
      return createFrom([...contents].map(([path, content]) => metaOf(path, content, tools)), async (path) => contents.get(path) ?? null, options);
    },

    async review(beforeId, after, options = {}) {
      const [old, now] = await Promise.all([files(beforeId), typeof after === 'string' ? files(after) : after]);
      const all = await summaries();
      const from = all.findIndex(({ id }) => id === beforeId);
      const to = typeof after === 'string' ? all.findIndex(({ id }) => id === after) : all.length - 1;
      // 사이의 모든 체크포인트에 적힌 이유 중 최근 것을 먼저 본다
      const annotations = all.slice(from + 1, to + 1).reverse().flatMap((checkpoint) => checkpoint.annotations);
      return createReviewSession(old, now, { ...options, annotations: [...(options.annotations ?? []), ...annotations] }, formats, tools);
    },

    async restoreOperations(id, current, paths) {
      const wanted = new Map((await files(id, paths)).map((file) => [file.path, file.content]));
      const now = new Map(current.map((file) => [file.path, file.content]));
      const included = (path: string) => !paths || paths.includes(path);
      const operations: FileOperation[] = [];
      for (const [path, content] of now) if (!wanted.has(path) && included(path)) operations.push({ type: 'delete', path, expected: content });
      for (const [path, content] of wanted) {
        const expected = now.get(path) ?? null;
        if (included(path) && !sameContent(expected, content)) operations.push({ type: 'write', path, content, expected });
      }
      return operations;
    },

    prune: (keepLatest) =>
      inTurn(async () => {
        const all = await storage.list();
        const gone = all.slice(0, Math.max(0, all.length - keepLatest));
        for (const { id } of gone) await storage.remove(id);
        if (gone.length) await storage.keepContents(new Set(all.slice(gone.length).flatMap((checkpoint) => Object.values(checkpoint.files).map((file) => file.hash))));
        return gone.map(({ id }) => id);
      }),
  };
}

export function createMemoryStorage(): CheckpointStorage {
  const checkpoints = new Map<string, Checkpoint>();
  const contents = new Map<string, Uint8Array>();
  return {
    list: async () => [...checkpoints.values()],
    save: async (checkpoint) => void checkpoints.set(checkpoint.id, checkpoint),
    remove: async (id) => void checkpoints.delete(id),
    hasContent: async (hash) => contents.has(hash),
    readContent: async (hash) => contents.get(hash) ?? null,
    writeContent: async (hash, bytes) => void contents.set(hash, bytes),
    async keepContents(hashes) {
      for (const hash of contents.keys()) if (!hashes.has(hash)) contents.delete(hash);
    },
  };
}
