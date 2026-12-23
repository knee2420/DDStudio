import type { IdMap, TreeItem, TreeProvider } from '../core/types';

/** 폴더는 객체, 나머지는 null. 예: { docs: { 'a.md': null }, 'README.md': null } */
export type MemoryTree = { [name: string]: MemoryTree | null };

interface Node {
  id: string;
  label: string;
  parentId: string | null;
  isFolder: boolean;
}

export interface MemoryTreeProvider extends Required<Omit<TreeProvider, 'canMove'>> {
  /** 바깥에서 바뀐 것처럼 고친다. 만든 항목의 id를 준다 */
  add(parentId: string | null, label: string, options?: { folder?: boolean }): string;
  remove(id: string): void;
  /** 이름으로 찾는다. 같은 이름이 여럿이면 처음 것 */
  idOf(label: string): string;
  /** 답을 늦춘다. 0이면 바로 준다 */
  setDelay(ms: number): void;
  /** 다음 요청 하나를 실패시킨다 */
  failNext(message: string): void;
}

/** 느림·실패·바깥 변경을 마음대로 만들 수 있는 가짜. id는 이름과 상관없이 정해져 이름을 바꿔도 그대로다. */
export function createMemoryTreeProvider(tree: MemoryTree, options: { delayMs?: number } = {}): MemoryTreeProvider {
  const nodes = new Map<string, Node>();
  const listeners = new Set<(parentIds?: readonly (string | null)[]) => void>();
  let delay = options.delayMs ?? 0;
  let failure: string | null = null;
  let seq = 0;

  const insert = (parentId: string | null, label: string, isFolder: boolean) => {
    const id = `n${(seq += 1)}`;
    nodes.set(id, { id, label, parentId, isFolder });
    return id;
  };
  const fill = (parentId: string | null, branch: MemoryTree) => {
    for (const [label, children] of Object.entries(branch)) {
      const id = insert(parentId, label, children !== null);
      if (children) fill(id, children);
    }
  };
  fill(null, tree);

  const emit = (...parentIds: (string | null)[]) => {
    for (const listener of [...listeners]) listener(parentIds);
  };
  const answer = <T>(make: () => T): Promise<T> => {
    const message = failure;
    failure = null;
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        try {
          if (message !== null) throw new Error(message);
          resolve(make());
        } catch (error) {
          reject(error as Error);
        }
      }, delay);
    });
  };
  const get = (id: string) => {
    const node = nodes.get(id);
    if (!node) throw new Error(`없는 항목입니다: ${id}`);
    return node;
  };
  const childrenOf = (parentId: string | null): TreeItem[] =>
    [...nodes.values()].filter((node) => node.parentId === parentId).map(({ id, label, isFolder }) => ({ id, label, isFolder }));

  return {
    getChildren(parentId) {
      if (delay === 0 && failure === null) return childrenOf(parentId);
      return answer(() => childrenOf(parentId));
    },
    onDidChange(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getAncestors(id) {
      const path: string[] = [];
      for (let parent = nodes.get(id)?.parentId; parent; parent = nodes.get(parent)?.parentId) path.unshift(parent);
      return path;
    },
    validateName: (_id, name) => (name ? null : '이름을 입력하세요'),
    rename: (id, name) =>
      answer((): IdMap | void => {
        const node = get(id);
        node.label = name;
        emit(node.parentId);
      }),
    move: (ids, targetId) =>
      answer((): IdMap | void => {
        const from = ids.map((id) => get(id).parentId);
        for (const id of ids) get(id).parentId = targetId;
        emit(...from, targetId);
      }),
    add(parentId, label, { folder = false } = {}) {
      const id = insert(parentId, label, folder);
      emit(parentId);
      return id;
    },
    remove(id) {
      const { parentId } = get(id);
      const visit = (target: string) => {
        for (const child of childrenOf(target)) visit(child.id);
        nodes.delete(target);
      };
      visit(id);
      emit(parentId);
    },
    idOf(label) {
      const node = [...nodes.values()].find((candidate) => candidate.label === label);
      if (!node) throw new Error(`없는 이름입니다: ${label}`);
      return node.id;
    },
    setDelay: (ms) => void (delay = ms),
    failNext: (message) => void (failure = message),
  };
}

/** 새 Provider가 규격을 지키는지 끝까지 읽어 보고 어긴 점을 돌려준다. 비어 있으면 통과. */
export async function findTreeProviderProblems(provider: TreeProvider): Promise<string[]> {
  const problems: string[] = [];
  const seen = new Set<string>();
  const { signal } = new AbortController();
  const visit = async (parentId: string | null, path: string[]) => {
    for (const item of await provider.getChildren(parentId, signal)) {
      const name = `"${item.label}"(${item.id})`;
      if (seen.has(item.id)) {
        problems.push(`id가 겹칩니다: ${name}`);
        continue;
      }
      seen.add(item.id);
      if (!item.label.trim()) problems.push(`이름이 비었습니다: ${name}`);
      const known = provider.getAncestors?.(item.id);
      if (known && known.join('\n') !== path.join('\n')) problems.push(`getAncestors가 실제 위치와 다릅니다: ${name}`);
      if (item.isFolder) await visit(item.id, [...path, item.id]);
    }
  };
  await visit(null, []);
  return problems;
}
