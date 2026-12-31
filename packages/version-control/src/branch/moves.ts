import type { FileDiffEntry, FileMeta, FolderMove } from '../contract/types';
import { basename, dirname, isInside } from '../lib/paths';

type Files = ReadonlyMap<string, FileMeta>;

/** 한쪽이 무엇을 어디로 옮겼는지 */
export interface Moves {
  /** 옛 경로 → 새 경로 */
  files: ReadonlyMap<string, string>;
  /** 같은 내용의 파일이 여럿이라 어느 것이 어디로 갔는지 알 수 없는 것 (옛 경로) */
  unsure: ReadonlySet<string>;
  /** 폴더째 옮긴 것. 위의 폴더로 설명되는 아래 폴더는 넣지 않는다 */
  folders: readonly FolderMove[];
}

/** 가장 가까운 폴더의 이동을 따라간 자리. 옮긴 폴더의 것이 아니면 그대로 */
export function follow(folders: readonly FolderMove[], path: string): string {
  const move = nearest(folders, path);
  return move ? `${move.to === '' ? '' : `${move.to}/`}${path.slice(move.from.length + 1)}` : path;
}

function nearest(folders: readonly FolderMove[], path: string): FolderMove | undefined {
  // 폴더를 자기 안으로 옮겼으면 이미 그 안에 있는 것은 더 옮기지 않는다
  const over = folders.filter(({ from, to }) => isInside(path, from) && !(isInside(to, from) && isInside(path, to)));
  return over.sort((a, b) => b.from.length - a.from.length)[0];
}

/** 얼마나 콕 집어 옮겼는지. 폴더째 옮긴 것보다 그 안의 폴더나 파일 하나를 옮긴 것이 크다 */
export function aimOf({ folders }: Moves, from: string, to: string): number {
  return follow(folders, from) === to ? nearest(folders, from)!.from.length : from.length + 1;
}

/** 폴더에 있던 것이 모두 떠났고, 가장 많이 간 곳이 하나면 폴더째 옮긴 것이다 */
function findFolders(moves: Iterable<readonly [string, string]>, after: readonly string[]): FolderMove[] {
  const votes = new Map<string, Map<string, number>>();
  for (const [oldPath, path] of moves) {
    // 이름까지 바꾼 것은 그 파일만 따로 옮긴 것일 수 있다
    if (basename(oldPath) !== basename(path)) continue;
    let [from, to] = [dirname(oldPath), dirname(path)];
    while (from !== '' && from !== to) {
      const found = votes.get(from) ?? new Map<string, number>();
      votes.set(from, found.set(to, (found.get(to) ?? 0) + 1));
      // 끝의 폴더 이름이 같으면 그 위의 폴더를 옮긴 것일 수 있다
      if (to === '' || basename(from) !== basename(to)) break;
      [from, to] = [dirname(from), dirname(to)];
    }
  }
  const folders: FolderMove[] = [];
  for (const [from, found] of [...votes].sort(([a], [b]) => a.length - b.length)) {
    const [first, second] = [...found].sort(([, a], [, b]) => b - a);
    const [to, count] = first!;
    if (second?.[1] === count) continue;
    if (after.some((path) => isInside(path, from) && !(isInside(to, from) && isInside(path, to)))) continue;
    if (follow(folders, `${from}/x`) !== `${to === '' ? '' : `${to}/`}x`) folders.push({ from, to });
  }
  return folders;
}

export function findMoves(entries: readonly FileDiffEntry[], before: Files, after: Files, /** 비었어도 남아 있는 폴더 */ left: readonly string[] = []): Moves {
  const present = [...after.keys(), ...left.map((folder) => `${folder}/`)];
  const files = new Map(entries.flatMap(({ oldPath, path }) => (oldPath === undefined ? [] : [[oldPath, path] as const])));
  const gone = new Set([...before.keys()].filter((path) => !after.has(path)));
  const come = new Set([...after.keys()].filter((path) => !before.has(path)));
  const twins = (paths: ReadonlySet<string>, side: Files) => {
    const seen = new Map<string, number>();
    for (const path of paths) seen.set(side.get(path)!.hash, (seen.get(side.get(path)!.hash) ?? 0) + 1);
    return (hash: string) => (seen.get(hash) ?? 0) > 1;
  };
  const [manyGone, manyCome] = [twins(gone, before), twins(come, after)];
  const isTwin = (path: string) => manyGone(before.get(path)!.hash) || manyCome(before.get(path)!.hash);

  // 어디로 갔는지 확실한 것만으로 폴더를 정하고, 나머지는 그 폴더를 따라간 것으로 본다
  const folders = findFolders([...files].filter(([from]) => !isTwin(from)), present);
  const unsure = new Set<string>();
  const taken = new Map([...files].map(([from, to]) => [to, from]));
  for (const from of gone) {
    const to = follow(folders, from);
    const isThere = to !== from && come.has(to);
    if (files.get(from) === to) continue;
    const other = taken.get(to);
    if (isThere && (other === undefined || isTwin(other)) && (isTwin(from) || !files.has(from))) {
      const old = files.get(from);
      files.set(from, to);
      taken.set(to, from);
      // 그 자리와 잘못 짝지었던 것은 내 옛 짝을 갖는다
      if (other !== undefined && old !== undefined) (files.set(other, old), taken.set(old, other));
      else if (other !== undefined) files.delete(other);
      else if (old !== undefined) taken.delete(old);
    } else if (files.has(from) && isTwin(from)) unsure.add(from);
  }
  for (const from of unsure) if (!files.has(from) || files.get(from) === follow(folders, from)) unsure.delete(from);
  if (folders.length > 0) return { files, unsure, folders };
  // 똑같은 파일뿐인 폴더도 모두 한곳으로 갔으면 알 수 있다
  return { files, unsure, folders: findFolders([...files].filter(([from]) => !unsure.has(from)), present) };
}
