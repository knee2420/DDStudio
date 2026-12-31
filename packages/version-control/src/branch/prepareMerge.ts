import type { DiffTools, FileContent, FileDiffEntry, FileMeta, FileOperation, FolderMove, OperationConflict, PreparedMerge, PreparedOperations, WorkspaceBranch, WorkspaceFile, WorkspaceHost } from '../contract/types';
import { dirname, isInside } from '../lib/paths';
import { diffWorkspace } from '../review/workspaceDiff';
import { aimOf, findMoves, follow, type Moves } from './moves';

type Metas = ReadonlyMap<string, FileMeta>;
/** 옮기면서 고쳤는지 보려고 읽는 파일의 수. 이보다 많으면 내용이 같은 것만 옮긴 것으로 본다 */
const MAX_READ = 200;

const metasOf = (files: readonly WorkspaceFile[], tools: DiffTools): Metas =>
  new Map(files.map(({ path, content }) => [path, { path, kind: typeof content === 'string' ? 'text' : 'binary', hash: tools.hash(content), size: content.length }]));

export interface BranchChanges {
  entries: FileDiffEntry[];
  moves: Moves;
}

export function compareFiles({ base, before, after, folders }: WorkspaceBranch, tools: DiffTools): BranchChanges {
  const [old, now] = [metasOf(before, tools), metasOf(after, tools)];
  // 담아 가지 않은 파일이 남아 있는 폴더는 폴더째 옮긴 것이 아니다
  const others = [...base].filter(([path]) => !old.has(path));
  const contents = { before: new Map(before.map((file) => [file.path, file.content])), after: new Map(after.map((file) => [file.path, file.content])) };
  const entries = pairSameName(diffWorkspace(Object.fromEntries(old), Object.fromEntries(now), ({ path }, side) => contents[side].get(path)!));
  const moves = findMoves(entries, new Map([...others, ...old]), new Map([...others, ...now]), folders);
  // 폴더를 보고 짝을 바로잡은 것이 있어 다시 적는다
  const arrived = new Set(moves.files.values());
  const rest = entries.filter(({ kind, path, oldPath }) => oldPath === undefined && !(kind === 'added' && arrived.has(path)) && !(kind === 'deleted' && moves.files.has(path)));
  const deleted = entries.flatMap(({ oldPath }) => (oldPath === undefined || moves.files.has(oldPath) ? [] : [oldPath]));
  return {
    entries: [
      ...rest,
      ...deleted.map((path): FileDiffEntry => ({ kind: 'deleted', path, contentChanged: true })),
      ...[...moves.files].map(([oldPath, path]): FileDiffEntry => ({ kind: dirname(oldPath) === dirname(path) ? 'renamed' : 'moved', path, oldPath, contentChanged: old.get(oldPath)!.hash !== now.get(path)!.hash })),
    ].sort((a, b) => a.path.localeCompare(b.path)),
    moves,
  };
}

/** 대소문자만 다른 이름으로 지우고 새로 쓴 것은 같은 파일이다. 윈도우와 맥에서는 두 파일이 될 수 없다 */
function pairSameName(entries: FileDiffEntry[]): FileDiffEntry[] {
  const deleted = new Map(entries.filter(({ kind }) => kind === 'deleted').map(({ path }) => [path.toLowerCase(), path]));
  const paired = new Set<string>();
  const next = entries.map((entry): FileDiffEntry => {
    const oldPath = entry.kind === 'added' ? deleted.get(entry.path.toLowerCase()) : undefined;
    if (oldPath === undefined) return entry;
    paired.add(oldPath);
    return { kind: 'renamed', path: entry.path, oldPath, contentChanged: true };
  });
  return next.filter(({ kind, path }) => !(kind === 'deleted' && paired.has(path)));
}

/** 갈라진 뒤 원본에서 옮겨진 것 */
async function movesOnHost(host: WorkspaceHost, { base, before }: WorkspaceBranch, current: Metas): Promise<Moves> {
  const gone = new Set([...base.keys()].filter((path) => !current.has(path)));
  if (gone.size === 0) return { files: new Map(), unsure: new Set(), folders: [] };
  const contents = new Map(before.filter(({ path }) => gone.has(path)).map(({ path, content }) => [path, content]));
  const same = new Set([...gone].map((path) => base.get(path)!.hash));
  const unknown = [...current.values()].filter(({ path, hash, kind }) => !base.has(path) && !same.has(hash) && kind === 'text');
  const read = new Map<string, FileContent>();
  if (contents.size > 0 && unknown.length <= MAX_READ) for (const { path } of unknown) read.set(path, (await host.read(path)) ?? new Uint8Array());
  // 바이트로 주면 비슷한지 견주지 않는다
  const entries = pairSameName(diffWorkspace(Object.fromEntries(base), Object.fromEntries(current), ({ path }, side) => (side === 'before' ? contents : read).get(path) ?? new Uint8Array()));
  return findMoves(entries, base, current);
}

/**
 * 따로 고친 폴더(branch)를 지금의 원본에 합칠 일을 정한다. 파일은 고치지 않는다.
 * 한쪽이 폴더를 옮겼으면 다른 쪽이 고치거나 새로 만든 것도 따라간다. 둘의 뜻이 어긋나면 정하지 않고 돌려준다.
 */
export async function prepareMerge(host: WorkspaceHost, branch: WorkspaceBranch, current: Metas, tools: DiffTools, prepare: (operations: readonly FileOperation[]) => Promise<PreparedOperations>): Promise<PreparedMerge> {
  const old = new Map(branch.before.map((file) => [file.path, file.content]));
  const made = new Map(branch.after.map((file) => [file.path, file.content]));
  const { entries, moves: mine } = compareFiles(branch, tools);
  const theirs = await movesOnHost(host, branch, current);

  const operations: FileOperation[] = [];
  const conflicts: OperationConflict[] = [];
  const followed: FolderMove[] = [];
  const handled = new Set<string>();
  const clash = async (operation: FileOperation, path: string) => conflicts.push({ operation, path, reason: 'moved', current: await host.read(path) });
  const goAlong = (from: string, to: string) => void (from !== to && followed.push({ from, to }));

  // 서로 상대의 폴더 안으로 옮겼다
  const isTangled = (path: string) => mine.folders.some(({ from, to }) => isInside(path, from) && !isInside(to, from) && isInside(follow(theirs.folders, to), from));

  for (const { kind, path, oldPath = path, contentChanged } of entries) {
    if (kind === 'added') {
      const to = current.has(path) ? path : follow(theirs.folders, path);
      goAlong(path, to);
      operations.push({ type: 'write', path: to, content: made.get(path)!, expected: null });
      continue;
    }
    const expected = old.get(oldPath)!;
    const content = made.get(path) ?? expected;
    const at = current.has(oldPath) ? oldPath : theirs.files.get(oldPath);
    handled.add(at ?? oldPath);
    if (kind === 'deleted') {
      const operation: FileOperation = { type: 'delete', path: at ?? oldPath, expected };
      // 방금 옮긴 파일을 지우자는 것이라 묻는다
      if (at !== undefined && at !== oldPath) await clash(operation, at);
      else if (at !== undefined) operations.push(operation);
      continue;
    }
    const edit = (to: string) => void (contentChanged && operations.push({ type: 'write', path: to, content, expected }));
    if (kind === 'modified') {
      if (at !== undefined && at !== oldPath && theirs.unsure.has(oldPath)) await clash({ type: 'write', path: at, content, expected }, at);
      else {
        goAlong(oldPath, at ?? oldPath);
        edit(at ?? oldPath);
      }
      continue;
    }

    const move = (from: string, to: string): FileOperation => ({ type: 'move', from, to, content, expected });
    if (at === undefined) operations.push(move(oldPath, path));
    else if (at === path) edit(path);
    else if (isTangled(oldPath) || theirs.unsure.has(oldPath) || (mine.unsure.has(oldPath) && current.get(at)!.hash !== branch.base.get(oldPath)?.hash)) await clash(move(at, path), at);
    else if (at === oldPath) {
      const to = follow(theirs.folders, path);
      goAlong(path, to);
      operations.push(move(at, to));
    } else {
      // 둘 다 옮겼다. 더 콕 집어 옮긴 쪽을 두고, 폴더째 옮긴 것은 그 위에 얹는다
      const [mineAim, theirAim] = [aimOf(mine, oldPath, path), aimOf(theirs, oldPath, at)];
      const to = mineAim > theirAim ? follow(theirs.folders, path) : follow(mine.folders, at);
      if (mineAim === theirAim) await clash(move(at, path), at);
      else if (to === at) (goAlong(path, at), edit(at));
      else (goAlong(path, to), operations.push(move(at, to)));
    }
  }

  // 내가 옮긴 폴더에 그사이 생긴 파일도 데려간다
  for (const path of current.keys()) {
    if (handled.has(path) || (branch.base.has(path) && !old.has(path))) continue;
    const to = follow(mine.folders, path);
    if (to === path || (old.has(path) && made.has(path))) continue;
    const content = await host.read(path);
    if (content === null) continue;
    const operation: FileOperation = { type: 'move', from: path, to, content, expected: content };
    if (isTangled(path)) {
      await clash(operation, path);
      continue;
    }
    goAlong(path, to);
    operations.push(operation);
  }

  // 따로 만든 둘이 한 자리로 모일 수 있다
  const targets = new Set<string>();
  const distinct = operations.filter((operation) => {
    if (operation.type === 'delete') return true;
    const path = operation.type === 'move' ? operation.to : operation.path;
    const isNew = !targets.has(path.toLowerCase());
    targets.add(path.toLowerCase());
    if (!isNew) conflicts.push({ operation, path, reason: 'occupied', current: null });
    return isNew;
  });

  const prepared = await prepare(distinct);
  return { ...prepared, conflicts: [...conflicts, ...prepared.conflicts], followed, folders: wholeFolders(mine.folders, prepared.operations, current) };
}

/** 안의 것이 빠짐없이 같은 곳으로 가고 받는 자리가 비어 있으면 폴더째 옮겨도 된다 */
function wholeFolders(folders: readonly FolderMove[], operations: readonly FileOperation[], current: Metas): FolderMove[] {
  const goes = new Map<string, string | null>();
  for (const one of operations) {
    if (one.type === 'move') goes.set(one.from, one.to);
    else if (one.type === 'delete') goes.set(one.path, null);
  }
  const writes = operations.flatMap((one) => (one.type === 'write' ? [one.path] : []));
  return folders.filter((folder) => {
    const { from, to } = folder;
    if (to === '' || isInside(to, from) || isInside(from, to)) return false;
    const inside = [...current.keys()].filter((path) => isInside(path, from));
    return (
      inside.some((path) => goes.get(path)) &&
      inside.every((path) => goes.get(path) === null || goes.get(path) === follow([folder], path)) &&
      ![...current.keys()].some((path) => isInside(path, to)) &&
      !writes.some((path) => isInside(path, from))
    );
  });
}
