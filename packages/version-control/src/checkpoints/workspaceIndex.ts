import type { CheckpointStorage, DiffTools, FileMeta, IndexedFile, WorkspaceHost } from '../contract/types';
import { eachInParallel } from '../lib/parallel';
import { normalizePath } from '../lib/paths';
import { metaOf } from './checkpoints';

/** 이보다 많이 알려 오면 하나씩 보지 않고 전체 목록을 본다 */
const MANY = 200;
const isInside = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);

/** 작업 폴더에 있는 파일의 지문. 내용은 들고 있지 않는다 */
export interface WorkspaceIndex {
  readonly files: ReadonlyMap<string, FileMeta>;
  /** 한 번은 다 읽었는지 */
  readonly hasRead: boolean;
  /** 다음에 볼 것을 적어 둔다. 인자가 없으면 모두 */
  mark(paths?: readonly string[]): void;
  /** 적어 둔 것을 읽는다. 모두 볼 때는 표시(stamps)가 달라진 파일만 읽는다. 실패하면 던지고, 적어 둔 것은 남는다 */
  read(): Promise<void>;
}

export function createWorkspaceIndex(host: WorkspaceHost, storage: CheckpointStorage, tools: DiffTools): WorkspaceIndex {
  const files = new Map<string, FileMeta>();
  /** 읽었을 때의 표시. 경로로 알려 와 읽은 파일은 표시를 모르므로 없다 */
  const stamps = new Map<string, string>();
  const waiting = new Set<string>();
  let isAllWaiting = true;
  let hasRead = false;
  let isLoaded = false;

  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = (work: () => Promise<void>): Promise<void> => {
    const result = queue.then(work);
    queue = result.catch(() => undefined);
    return result;
  };

  const forget = (path: string) => {
    files.delete(path);
    stamps.delete(path);
  };
  const readFiles = (paths: readonly string[], seen?: ReadonlyMap<string, string>) =>
    eachInParallel(paths, async (path) => {
      // 표시는 읽기 전에 본 것이라, 읽는 사이에 고쳐지면 다음에 다시 읽는다
      const content = await host.read(path);
      if (content === null) return forget(path);
      files.set(path, metaOf(path, content, tools));
      const stamp = seen?.get(path);
      if (stamp === undefined) stamps.delete(path);
      else stamps.set(path, stamp);
    });

  /** 지난번에 앱을 끄기 전의 지문. 이것이 있으면 켤 때도 바뀐 파일만 읽는다 */
  const load = async () => {
    if (isLoaded) return;
    for (const { stamp, ...meta } of host.stamps ? ((await storage.readIndex?.()) ?? []) : []) {
      files.set(meta.path, meta);
      stamps.set(meta.path, stamp);
    }
    isLoaded = true;
  };
  const save = async () => {
    const indexed = [...files.values()].flatMap((meta): IndexedFile[] => {
      const stamp = stamps.get(meta.path);
      return stamp === undefined ? [] : [{ ...meta, stamp }];
    });
    // 빨리 켜려고 두는 것이라 남기지 못해도 다음에 다시 읽으면 된다
    await storage.writeIndex?.(indexed).catch(() => undefined);
  };

  const readWaiting = async () => {
    await load();
    const [isAll, paths] = [isAllWaiting, [...waiting]];
    if (!isAll && paths.length === 0) return;
    isAllWaiting = false;
    waiting.clear();
    try {
      const known = paths.filter((path) => files.has(path));
      await readFiles(known);
      // 아는 파일의 내용만 바뀌었으면 목록을 볼 필요가 없다. 폴더째 생기거나 사라지면 목록으로 알아낸다
      if (!isAll && known.length === paths.length && known.every((path) => files.has(path))) return;
      // 표시를 줄 수 있으면 알려 온 자리만 본다. 파일 하나를 옮길 때마다 작업 폴더를 다 훑지 않는다
      const within = isAll || !host.stamps || paths.length > MANY ? undefined : paths;
      const isSeen = (path: string) => !within || within.some((folder) => isInside(path, folder));
      const seen = await host.stamps?.(within);
      const listed = new Set([...(seen ? seen.keys() : await host.list())].filter(isSeen));
      const gone = [...files.keys()].filter((path) => !listed.has(path) && isSeen(path));
      gone.forEach(forget);
      const changed = [...listed].filter((path) => !files.has(path) || (isAll && (!seen || stamps.get(path) !== seen.get(path))));
      await readFiles(changed, seen);
      if (isAll && seen && gone.length + changed.length > 0) await save();
    } catch (error) {
      isAllWaiting ||= isAll;
      for (const path of paths) waiting.add(path);
      throw error;
    }
    hasRead = true;
  };

  return {
    files,
    get hasRead() {
      return hasRead;
    },
    mark(paths) {
      if (paths) for (const path of paths) waiting.add(normalizePath(path));
      else isAllWaiting = true;
    },
    read: () => inTurn(readWaiting),
  };
}
