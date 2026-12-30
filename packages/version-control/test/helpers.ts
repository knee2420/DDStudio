import { createVersionControl, type FileContent, type ReviewOptions, type WorkspaceFile, type WorkspaceHost } from '../src/index';
import { readBlocks } from '../dev/documentBlocks';

export const files = (contents: Record<string, FileContent>): WorkspaceFile[] => Object.entries(contents).map(([path, content]) => ({ path, content }));

/** 파일 하나를 견준다 */
export function reviewOne(path: string, before: string, after: string, options?: ReviewOptions) {
  const session = createVersionControl(undefined, { readBlocks }).review(files({ [path]: before }), files({ [path]: after }), options);
  const review = session.getState().files[0]!;
  return { session, review, changes: review.changes, undo: (...ids: string[]) => review.compose(new Set(ids)) as string };
}

export function memoryHost(contents: Record<string, FileContent>, options: { failOn?: string } = {}) {
  const store = new Map(Object.entries(contents));
  const guard = (path: string) => {
    if (path === options.failOn) throw new Error(`${path}: 쓸 수 없습니다`);
  };
  const host: WorkspaceHost = {
    list: async () => [...store.keys()],
    read: async (path) => store.get(path) ?? null,
    async write(path, content, expected) {
      guard(path);
      if ((store.get(path) ?? null) !== expected) throw new Error(`${path}: 예상과 다릅니다`);
      store.set(path, content);
    },
    async remove(path) {
      guard(path);
      store.delete(path);
    },
    async move(from, to) {
      guard(to);
      if (store.has(to)) throw new Error(`${to}: 이미 있습니다`);
      store.set(to, store.get(from)!);
      store.delete(from);
    },
  };
  return { host, contents: () => Object.fromEntries([...store].sort(([a], [b]) => (a < b ? -1 : 1))) };
}

/** 같은 씨앗이면 같은 순서로 나오는 난수 */
export function seeded(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { chance: (p: number) => next() < p, below: (n: number) => Math.floor(next() * n) };
}
