import { basename, dirname, extension } from '../lib/paths';
import { similarity } from '../lib/similarity';
import type { FileChangeKind, FileContent, FileDiffEntry, WorkspaceDiffStats } from '../contract/types';

interface Side {
  path: string;
  hash: string;
  size: number;
}

/** 이만큼 비슷해야 같은 파일을 옮긴 것으로 본다 */
const SAME_FILE = 0.6;

/**
 * 두 시점의 파일 목록을 견준다. 사라진 파일과 생긴 파일의 내용이 같거나 비슷하면 옮긴 것으로 묶는다.
 * read는 비슷한지 볼 때만 부른다.
 */
export function diffWorkspace(before: Record<string, Side>, after: Record<string, Side>, read: (side: Side, from: 'before' | 'after') => FileContent): FileDiffEntry[] {
  const entries: FileDiffEntry[] = [];
  const removed = new Map(Object.entries(before).filter(([path]) => !after[path]));
  const added = new Map(Object.entries(after).filter(([path]) => !before[path]));
  for (const [path, side] of Object.entries(after)) {
    if (before[path] && before[path].hash !== side.hash) entries.push({ kind: 'modified', path, contentChanged: true });
  }

  const pair = (from: Side, to: Side) => {
    removed.delete(from.path);
    added.delete(to.path);
    entries.push({ kind: dirname(from.path) === dirname(to.path) ? 'renamed' : 'moved', path: to.path, oldPath: from.path, contentChanged: from.hash !== to.hash });
  };
  // 내용이 같은 것이 여럿이면 이름이 같은 것부터. 빈 파일끼리는 같은 파일이라고 볼 수 없다
  for (const sameName of [true, false]) {
    for (const to of [...added.values()]) {
      if (to.size === 0) continue;
      const from = [...removed.values()].find((side) => side.hash === to.hash && (!sameName || basename(side.path) === basename(to.path)));
      if (from) pair(from, to);
    }
  }

  const candidates: Array<{ from: Side; to: Side; score: number }> = [];
  const texts = new Map<Side, FileContent>();
  const text = (side: Side, from: 'before' | 'after') => texts.get(side) ?? texts.set(side, read(side, from)).get(side)!;
  if (removed.size * added.size <= 10_000) {
    for (const from of removed.values()) {
      for (const to of added.values()) {
        const [small, large] = [Math.min(from.size, to.size), Math.max(from.size, to.size)];
        if (small === 0 || extension(from.path) !== extension(to.path) || small < large * 0.4) continue;
        const [a, b] = [text(from, 'before'), text(to, 'after')];
        if (typeof a !== 'string' || typeof b !== 'string') continue;
        const score = similarity(a, b);
        if (score >= SAME_FILE) candidates.push({ from, to, score: score + (basename(from.path) === basename(to.path) ? 0.2 : 0) });
      }
    }
  }
  for (const { from, to } of candidates.sort((a, b) => b.score - a.score)) {
    if (removed.has(from.path) && added.has(to.path)) pair(from, to);
  }

  for (const path of added.keys()) entries.push({ kind: 'added', path, contentChanged: true });
  for (const path of removed.keys()) entries.push({ kind: 'deleted', path, contentChanged: true });
  return entries.sort((a, b) => a.path.localeCompare(b.path));
}

export function countKinds(entries: readonly FileDiffEntry[]): WorkspaceDiffStats {
  const stats: Record<FileChangeKind, number> = { added: 0, modified: 0, deleted: 0, renamed: 0, moved: 0 };
  for (const entry of entries) stats[entry.kind] += 1;
  return stats;
}
