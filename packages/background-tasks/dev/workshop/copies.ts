import { FileSystemError, sha256Hex, type FileSystemProvider } from 'filesystem';
import { createLocalLightProvider } from 'filesystem/node';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deserialize, serialize } from 'node:v8';
import { covers, type Area, type Change, type Conflict, type MergeResult, type Workspaces } from 'orchestration';
import type { FileContent, PreparedMerge, VersionControl, WorkspaceBranch, WorkspaceHost } from 'version-control';

const bytesOf = (content: FileContent) => (typeof content === 'string' ? new TextEncoder().encode(content) : content);
function contentOf(bytes: Uint8Array): FileContent {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return new Uint8Array(bytes);
  }
}
const isCode = (error: unknown, ...codes: string[]) => error instanceof FileSystemError && codes.includes(error.code);

/** filesystem을 version-control에 잇는다 */
export function hostOf(files: FileSystemProvider): WorkspaceHost {
  const listed = async () => (await files.listDir('', { recursive: true })).filter(({ kind }) => kind === 'file');
  return {
    list: async () => (await listed()).map(({ path }) => path),
    stamps: async () => new Map((await listed()).map(({ path, size, mtimeMs }) => [path, `${size}:${mtimeMs}`])),
    async read(path) {
      // 있는지 본 뒤 읽으면 그사이 사라질 수 있다
      try {
        return contentOf((await files.readBytes(path)).data);
      } catch (error) {
        if (isCode(error, 'NOT_FOUND')) return null;
        throw error;
      }
    },
    write: async (path, content, expected) => void (await files.writeBytes(path, bytesOf(content), expected === null ? { createOnly: true } : { expectedVersion: sha256Hex(bytesOf(expected)) })),
    remove: (path) => files.moveToTrash(path),
    move: (from, to) => files.rename(from, to),
    moveFolder: (from, to) =>
      files.rename(from, to).then(
        () => true,
        (error: unknown) => {
          if (isCode(error, 'NOT_FOUND', 'ALREADY_EXISTS')) return false;
          throw error;
        },
      ),
  };
}

/** 다 적힌 것만 보이게 한다. 적다가 꺼지면 없는 것과 같다 */
export async function saveWhole(path: string, data: Uint8Array | string) {
  await writeFile(`${path}.tmp`, data);
  await rename(`${path}.tmp`, path);
}
async function load<T>(path: string): Promise<T | null> {
  const data = await readFile(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  return data && (deserialize(data) as T);
}

const REASONS = { changed: '같은 곳을 서로 다르게 고쳤습니다', missing: '다른 쪽에서 지웠습니다', occupied: '같은 이름의 파일이 이미 있습니다', moved: '다른 쪽에서 옮겼습니다' };

/** 디스크에 있는 폴더를 넘겨받아 일마다 사본을 준다. 합치기 전에 할 일을 적어 두어, 도중에 꺼져도 마저 한다 */
export function createCopies({ host, engine, dir }: { host: WorkspaceHost; engine: VersionControl; dir: string }) {
  /** id는 runId/사본 이름 */
  const at = (id: string, ...rest: string[]) => join(dir, ...id.split('/'), ...rest);
  const startOf = async (id: string) => (await load<Pick<WorkspaceBranch, 'base' | 'before'>>(at(id, 'start.bin')))!;
  /** 사본 안의 파일. 에이전트의 도구는 이것만 받는다 */
  const filesOf = (id: string) => createLocalLightProvider({ rootDir: at(id, 'files'), host: { moveToTrash: (path) => rm(path, { recursive: true }) } });

  const copy = async (id: string, start: Pick<WorkspaceBranch, 'base' | 'before'>, areas: readonly string[]) => {
    const [base, before] = [new Map(start.base), new Map(start.before.map((file) => [file.path, file.content]))];
    const mine = hostOf(await filesOf(id));
    const current = await engine.scan(host);
    const isNew = (path: string) => !before.has(path) && areas.some((area) => covers(area, path));
    for (const path of base.keys()) if (isNew(path)) base.delete(path);
    for (const [path, meta] of current) {
      if (!isNew(path)) continue;
      const content = await host.read(path);
      if (content === null) continue;
      await mine.write(path, content, null);
      base.set(path, meta);
      before.set(path, content);
    }
    if (start.base.size === 0) for (const [path, meta] of current) if (!base.has(path)) base.set(path, meta);
    await saveWhole(at(id, 'start.bin'), serialize({ base, before: [...before].map(([path, content]) => ({ path, content })) }));
  };

  const branchOf = async (id: string): Promise<WorkspaceBranch> => {
    const mine = await filesOf(id);
    const entries = await mine.listDir('', { recursive: true });
    const read = hostOf(mine);
    const after = await Promise.all(entries.filter(({ kind }) => kind === 'file').map(async ({ path }) => ({ path, content: (await read.read(path))! })));
    return { ...(await startOf(id)), after, folders: entries.filter(({ kind }) => kind === 'directory').map(({ path }) => path) };
  };

  const changes = async (id: string): Promise<Change[]> => {
    const { files, folders } = engine.compare(await branchOf(id));
    const isCarried = (from: string, to: string) => folders.some((folder) => from.startsWith(`${folder.from}/`) && to === `${folder.to}${from.slice(folder.from.length)}`);
    return [
      ...folders.map(({ from, to }): Change => ({ type: 'move', path: from, to, folder: true })),
      ...files.flatMap(({ kind, path, oldPath, contentChanged }): Change[] => {
        if (oldPath === undefined) return [{ type: kind === 'deleted' ? 'delete' : 'write', path }];
        return [...(isCarried(oldPath, path) ? [] : [{ type: 'move' as const, path: oldPath, to: path }]), ...(contentChanged ? [{ type: 'write' as const, path }] : [])];
      }),
    ];
  };

  const workspaces: Workspaces = {
    async open({ runId, stepId, reads, writes }) {
      const id = `${runId}/${stepId}-${randomUUID().slice(0, 8)}`;
      await mkdir(at(id, 'files'), { recursive: true });
      await copy(id, { base: new Map(), before: [] }, [...reads, ...writes.map(({ path }) => path)]);
      return id;
    },
    widen: async (id, writes: Area[]) => copy(id, await startOf(id), writes.map(({ path }) => path)),
    changes: async (id) => (await load<Change[]>(at(id, 'done.bin'))) ?? changes(id),
    async merge(id): Promise<MergeResult> {
      const conflict = (conflicts: Conflict[]): MergeResult => ({ status: 'conflict', conflicts });
      const done = await load<Change[]>(at(id, 'done.bin'));
      if (done) return { status: 'merged', changed: done };
      const changed = await changes(id);
      const left = await load<Pick<PreparedMerge, 'operations' | 'folders'>>(at(id, 'plan.bin'));
      if (left) {
        const result = await engine.recover(host, left.operations, left.folders);
        if (!result.ok) {
          if (result.conflicts.length === 0) throw new Error(result.error);
          await rm(at(id, 'plan.bin'));
          return conflict(result.conflicts.map((path) => ({ path, kind: 'changed', message: REASONS.changed })));
        }
      } else {
        const { operations, folders, conflicts } = await engine.prepareMerge(host, await branchOf(id));
        if (conflicts.length > 0) return conflict(conflicts.map(({ path, reason }) => ({ path, kind: reason, message: REASONS[reason] })));
        await saveWhole(at(id, 'plan.bin'), serialize({ operations, folders }));
        const result = await engine.apply(host, operations, folders);
        if (!result.ok) {
          // 돌려놓지 못한 것이 있으면 적어 둔 것을 남긴다. 다음에 마저 한다
          if (result.notRolledBack.length > 0) throw new Error(`${result.error} (돌려놓지 못함: ${result.notRolledBack.join(', ')})`);
          await rm(at(id, 'plan.bin'));
          return conflict([{ path: '', kind: 'changed', message: result.error }]);
        }
      }
      await saveWhole(at(id, 'done.bin'), serialize(changed));
      return { status: 'merged', changed };
    },
    discard: (id) => rm(at(id), { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }),
    list: async (runId) => (await readdir(join(dir, runId)).catch(() => [])).map((name) => `${runId}/${name}`),
  };
  return { workspaces, filesOf };
}
