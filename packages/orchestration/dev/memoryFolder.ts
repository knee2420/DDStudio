import type { Change, Conflict, Workspaces } from '../src/index';

type Files = Map<string, string>;
interface Space {
  runId: string;
  stepId: string;
  base: Files;
  now: Files;
  folderMoves: { path: string; to: string }[];
  merged: Change[] | null;
}

const inside = (folder: string, path: string) => folder === '' || path === folder || path.startsWith(`${folder}/`);

/** 줄 수가 같으면 줄마다 합친다. 같은 줄을 다르게 고쳤으면 null */
function mergeLines(base: string, mine: string, theirs: string): string | null {
  const [b, m, t] = [base, mine, theirs].map((text) => text.split('\n')) as [string[], string[], string[]];
  if (b.length !== m.length || b.length !== t.length) return null;
  const lines = b.map((line, i) => (m[i] === line ? t[i] : t[i] === line || t[i] === m[i] ? m[i] : undefined));
  return lines.includes(undefined) ? null : lines.join('\n');
}

/** 메모리에만 있는 폴더. 일마다 사본을 주고 합친다. 시험과 스토리북에서 쓴다 */
export function createMemoryFolder(first: Record<string, string>) {
  let files: Files = new Map(Object.entries(first));
  const spaces = new Map<string, Space>();
  /** 일마다 원본에 실제로 합친 횟수 */
  const merges = new Map<string, number>();
  let seq = 0;
  const spaceOf = (id: string) => {
    const space = spaces.get(id);
    if (!space) throw new Error(`없는 작업 공간: ${id}`);
    return space;
  };

  function changesOf({ base, now, folderMoves }: Space): Change[] {
    const moved = folderMoves.map(({ path, to }): Change => ({ type: 'move', path, to, folder: true }));
    const byMove = (path: string) => folderMoves.some((move) => inside(move.path, path) || inside(move.to, path));
    const paths = [...new Set([...base.keys(), ...now.keys()])].filter((path) => base.get(path) !== now.get(path) && !byMove(path));
    return [...moved, ...paths.map((path): Change => ({ type: now.has(path) ? 'write' : 'delete', path }))];
  }

  function merge(space: Space): Conflict[] {
    const next = new Map(files);
    const conflicts: Conflict[] = [];
    for (const path of new Set([...space.base.keys(), ...space.now.keys()])) {
      const [base, mine, theirs] = [space.base.get(path), space.now.get(path), files.get(path)];
      if (mine === base || mine === theirs) continue;
      const say = (kind: string, message: string) => conflicts.push({ path, kind, message });
      if (theirs === base) {
        if (mine === undefined) next.delete(path);
        else next.set(path, mine);
      } else if (base === undefined) say('same-name', '같은 이름의 파일이 이미 생겼습니다');
      else if (mine === undefined) say('delete-edited', '지우려는 파일을 다른 쪽에서 고쳤습니다');
      else if (theirs === undefined) say('edit-deleted', '고친 파일을 다른 쪽에서 지웠습니다');
      else {
        const text = mergeLines(base, mine, theirs);
        if (text === null) say('same-line', '같은 줄을 서로 다르게 고쳤습니다');
        else next.set(path, text);
      }
    }
    if (conflicts.length === 0) files = next;
    return conflicts;
  }

  const workspaces: Workspaces = {
    async open({ runId, stepId }) {
      const id = `space-${++seq}`;
      spaces.set(id, { runId, stepId, base: new Map(files), now: new Map(files), folderMoves: [], merged: null });
      return id;
    },
    changes: async (id) => {
      const space = spaceOf(id);
      return space.merged ?? changesOf(space);
    },
    async merge(id) {
      const space = spaceOf(id);
      if (space.merged) return { status: 'merged', changed: space.merged };
      const changed = changesOf(space);
      const conflicts = merge(space);
      if (conflicts.length > 0) return { status: 'conflict', conflicts };
      space.merged = changed;
      merges.set(space.stepId, (merges.get(space.stepId) ?? 0) + 1);
      return { status: 'merged', changed };
    },
    discard: async (id) => void spaces.delete(id),
    list: async (runId) => [...spaces].filter(([, space]) => space.runId === runId).map(([id]) => id),
  };

  return {
    workspaces,
    merges,
    spaces: () => [...spaces.keys()],
    files: () => Object.fromEntries([...files].sort(([a], [b]) => (a < b ? -1 : 1))),
    /** 사람이 원본을 바로 고친다 */
    write: (path: string, text: string) => void files.set(path, text),
    /** 작업 공간 안에서 고친다 */
    in(id: string | null) {
      const { now, folderMoves } = spaceOf(id!);
      return {
        read: (path: string) => now.get(path),
        write: (path: string, text: string) => void now.set(path, text),
        remove: (path: string) => void now.delete(path),
        moveFolder(path: string, to: string) {
          for (const [file, text] of [...now]) {
            if (!inside(path, file)) continue;
            now.delete(file);
            now.set(`${to}${file.slice(path.length)}`, text);
          }
          folderMoves.push({ path, to });
        },
      };
    },
  };
}
export type MemoryFolder = ReturnType<typeof createMemoryFolder>;
