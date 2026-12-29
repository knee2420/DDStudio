import { messageOf } from './errors';
import type { IdMap, TreeItem, TreeProvider } from './types';

type FolderId = string | null;

export interface FolderState {
  status: 'loading' | 'ready' | 'error';
  /** 다시 읽는 동안과 실패했을 때는 마지막으로 읽은 내용 */
  children: readonly string[];
  error?: string;
}

export interface TreeNode extends TreeItem {
  parentId: FolderId;
}

export interface TreeState {
  /** 한 번이라도 읽은 폴더. 맨 위는 null */
  folders: ReadonlyMap<FolderId, FolderState>;
  items: ReadonlyMap<string, TreeNode>;
  expanded: readonly string[];
  selected: readonly string[];
  /** 이름을 입력하고 있는 항목 */
  renaming: string | null;
  /** 바깥의 답을 기다리는 항목 → 그동안 보여 줄 이름 */
  pending: ReadonlyMap<string, string>;
  /** 마지막으로 실패한 이름 바꾸기·옮기기 */
  problem: string | null;
}

export interface TreeStoreOptions {
  /** 처음에 펼쳐 둘 폴더. 아직 읽지 않은 깊은 폴더도 되며, 위에서부터 차례로 펼쳐진다 */
  expanded?: readonly string[];
  selected?: readonly string[];
}

export interface TreeStore {
  getState(): TreeState;
  subscribe(listener: () => void): () => void;
  /** 읽기와 변경 감시를 시작한다. 돌려준 함수로 멈춘다 */
  connect(): () => void;
  setExpanded(ids: readonly string[]): void;
  select(ids: readonly string[]): void;
  /** 폴더를 다시 읽는다. 인자가 없으면 전체 */
  refresh(parentIds?: readonly FolderId[]): void;
  /** 위 폴더를 차례로 펼쳐 항목을 고른다. 없으면 false */
  reveal(id: string): Promise<boolean>;
  startRename(id: string): void;
  cancelRename(): void;
  /** 쓸 수 없는 이름이면 이유를 준다 */
  validateName(id: string, name: string): string | null;
  /** 바깥이 받아들이면 true. 실패하면 원래대로 돌아가고 problem에 이유가 남는다 */
  rename(id: string, name: string): Promise<boolean>;
  canMove(ids: readonly string[], targetId: FolderId): boolean;
  move(ids: readonly string[], targetId: FolderId): Promise<boolean>;
  dismissProblem(): void;
}

const LOADING: FolderState = { status: 'loading', children: [] };

export function createTreeStore(provider: TreeProvider, options: TreeStoreOptions = {}): TreeStore {
  let state: TreeState = {
    folders: new Map([[null, LOADING]]),
    items: new Map(),
    expanded: options.expanded ?? [],
    selected: options.selected ?? [],
    renaming: null,
    pending: new Map(),
    problem: null,
  };
  const listeners = new Set<() => void>();
  const loads = new Map<FolderId, AbortController>();
  const waiters = new Map<FolderId, (() => void)[]>();
  /** 접혀 있는 동안 바뀐 폴더. 다시 펼칠 때 읽는다 */
  const stale = new Set<string>();
  let connected = false;
  let mutating = 0;
  /** 바꾸는 도중에 온 변경 알림. 끝난 뒤에 처리해야 옛 id와 새 id를 이을 수 있다 */
  let queued: Set<FolderId> | 'all' | null = null;

  const set = (patch: Partial<TreeState>) => {
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  };

  const wake = (id: FolderId) => {
    const waiting = waiters.get(id) ?? [];
    waiters.delete(id);
    for (const resolve of waiting) resolve();
  };

  /** 사라진 항목과 그 아래를 지운 새 상태. 다른 폴더로 옮겨 간 항목은 남긴다 */
  const drop = (ids: Iterable<string>, folders: Map<FolderId, FolderState>, items: Map<string, TreeNode>) => {
    const gone = new Set<string>();
    const visit = (id: string) => {
      gone.add(id);
      for (const child of folders.get(id)?.children ?? []) if (items.get(child)?.parentId === id) visit(child);
      items.delete(id);
      folders.delete(id);
      stale.delete(id);
      loads.get(id)?.abort();
      loads.delete(id);
      wake(id);
    };
    for (const id of ids) visit(id);
    return gone;
  };

  /** 다시 읽었지만 달라진 것이 없는지. 파일의 내용만 바뀌었을 때 큰 목록을 통째로 다시 그리지 않게 한다 */
  const isSame = (parentId: FolderId, children: readonly TreeItem[]) => {
    const folder = state.folders.get(parentId);
    return (
      folder?.status === 'ready' &&
      folder.children.length === children.length &&
      children.every((child, index) => {
        const before = state.items.get(child.id);
        return folder.children[index] === child.id && before?.parentId === parentId && before.label === child.label && before.isFolder === child.isFolder && before.detail === child.detail;
      })
    );
  };

  const settle = (parentId: FolderId, children: readonly TreeItem[]) => {
    if (isSame(parentId, children)) {
      wake(parentId);
      loadExpanded(children.filter((child) => child.isFolder).map((child) => child.id));
      return;
    }
    const folders = new Map(state.folders);
    const items = new Map(state.items);
    const nextIds = new Set(children.map((child) => child.id));
    const vanished = (folders.get(parentId)?.children ?? []).filter((id) => !nextIds.has(id) && items.get(id)?.parentId === parentId);
    const gone = drop(vanished, folders, items);

    for (const child of children) {
      const before = items.get(child.id);
      if (before && before.parentId !== parentId) {
        const old = folders.get(before.parentId);
        if (old) folders.set(before.parentId, { ...old, children: old.children.filter((id) => id !== child.id) });
      }
      if (!child.isFolder && folders.has(child.id)) {
        for (const id of drop([child.id], folders, items)) gone.add(id);
      }
      items.set(child.id, { ...child, parentId });
    }
    folders.set(parentId, { status: 'ready', children: [...nextIds] });

    const keep = (ids: readonly string[]) => (ids.some((id) => gone.has(id)) ? ids.filter((id) => !gone.has(id) || nextIds.has(id)) : ids);
    set({
      folders,
      items,
      expanded: keep(state.expanded),
      selected: keep(state.selected),
      renaming: state.renaming !== null && gone.has(state.renaming) ? null : state.renaming,
    });
    wake(parentId);
    loadExpanded(children.filter((child) => child.isFolder).map((child) => child.id));
  };

  const load = (parentId: FolderId) => {
    loads.get(parentId)?.abort();
    const controller = new AbortController();
    loads.set(parentId, controller);
    if (parentId !== null) stale.delete(parentId);

    const isCurrent = () => loads.get(parentId) === controller;
    const succeed = (children: readonly TreeItem[]) => {
      if (!isCurrent()) return;
      loads.delete(parentId);
      settle(parentId, children);
    };
    const fail = (error: unknown) => {
      if (!isCurrent()) return;
      loads.delete(parentId);
      const children = state.folders.get(parentId)?.children ?? [];
      set({ folders: new Map(state.folders).set(parentId, { status: 'error', children, error: messageOf(error) }) });
      wake(parentId);
    };

    try {
      const result = provider.getChildren(parentId, controller.signal);
      if (!('then' in result)) return succeed(result);
      // 이미 보이는 목록을 다시 읽는 동안에는 그대로 둔다
      const folder = state.folders.get(parentId);
      if (folder?.status !== 'ready') set({ folders: new Map(state.folders).set(parentId, { status: 'loading', children: folder?.children ?? [] }) });
      result.then(succeed, fail);
    } catch (error) {
      fail(error);
    }
  };

  /** 펼쳐져 있는데 아직 읽지 않은 폴더를 읽는다 */
  const loadExpanded = (ids: readonly string[]) => {
    if (!connected) return;
    for (const id of ids) {
      const folder = state.folders.get(id);
      const needed = !folder || folder.status === 'error' || stale.has(id);
      if (needed && !loads.has(id) && state.expanded.includes(id) && state.items.get(id)?.isFolder) load(id);
    }
  };

  const refresh = (parentIds?: readonly FolderId[]) => {
    if (!connected) return;
    if (mutating > 0) {
      if (!parentIds) queued = 'all';
      else if (queued !== 'all') queued = new Set([...(queued ?? []), ...parentIds]);
      return;
    }
    for (const id of parentIds ? new Set(parentIds) : [...state.folders.keys()]) {
      if (id === null) load(null);
      else if (!state.folders.has(id)) continue;
      else if (state.expanded.includes(id)) load(id);
      else stale.add(id);
    }
  };

  /** 옛 id를 새 id로 바꾼다. 펼침과 선택이 이름을 바꾼 뒤에도 이어진다 */
  const rekey = (map: IdMap) => {
    const folderId = (id: FolderId) => (id === null ? null : map(id));
    const move = <T>(record: Map<FolderId, T>) => {
      const entries = [...record];
      record.clear();
      for (const [id, value] of entries) record.set(folderId(id), value);
    };
    // 읽던 폴더의 id가 바뀌면 옛 id로 온 답은 쓸 수 없으므로 새 id로 다시 읽는다
    const restarted: string[] = [];
    for (const [id, controller] of [...loads]) {
      if (id === null || map(id) === id) continue;
      controller.abort();
      loads.delete(id);
      restarted.push(map(id));
    }
    move(waiters);
    const oldStale = [...stale];
    stale.clear();
    for (const id of oldStale) stale.add(map(id));
    set({
      folders: new Map([...state.folders].map(([id, folder]) => [folderId(id), { ...folder, children: folder.children.map(map) }])),
      items: new Map([...state.items].map(([id, item]) => [map(id), { ...item, id: map(id), parentId: folderId(item.parentId) }])),
      expanded: state.expanded.map(map),
      selected: state.selected.map(map),
    });
    for (const id of restarted) load(id);
  };

  const reparent = (ids: readonly string[], targetId: FolderId) => {
    const folders = new Map(state.folders);
    const items = new Map(state.items);
    for (const id of ids) {
      const item = items.get(id);
      if (!item) continue;
      const from = folders.get(item.parentId);
      if (from) folders.set(item.parentId, { ...from, children: from.children.filter((child) => child !== id) });
      const to = folders.get(targetId);
      if (to) folders.set(targetId, { ...to, children: [...to.children.filter((child) => child !== id), id] });
      items.set(id, { ...item, parentId: targetId });
    }
    set({ folders, items });
  };

  const mutate = async (labels: ReadonlyMap<string, string>, affected: readonly FolderId[], run: () => Promise<IdMap | void>, after?: (map: IdMap) => void) => {
    mutating += 1;
    set({ pending: new Map([...state.pending, ...labels]), problem: null });
    let map: IdMap = (id) => id;
    let problem: string | null = null;
    try {
      map = (await run()) ?? map;
      rekey(map);
      after?.(map);
    } catch (error) {
      problem = messageOf(error);
    }
    mutating -= 1;
    const pending = new Map(state.pending);
    for (const id of labels.keys()) pending.delete(id);
    set({ pending, ...(problem !== null && { problem }) });

    // 바뀐 것을 바깥에서 다시 읽어 확인한다. 실패했더라도 일부가 옮겨졌을 수 있다
    refresh(affected.map((id) => (id === null ? null : map(id))));
    if (mutating === 0 && queued) {
      const waiting = queued;
      queued = null;
      refresh(waiting === 'all' ? undefined : [...waiting]);
    }
    return problem === null;
  };

  const ancestorsOf = (id: string): readonly string[] => {
    const known: string[] = [];
    for (let parent = state.items.get(id)?.parentId; parent; parent = state.items.get(parent)?.parentId) known.unshift(parent);
    return state.items.has(id) ? known : (provider.getAncestors?.(id) ?? []);
  };
  const settled = (id: FolderId) =>
    loads.has(id) ? new Promise<void>((resolve) => void waiters.set(id, [...(waiters.get(id) ?? []), resolve])) : Promise.resolve();

  const store: TreeStore = {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    connect() {
      connected = true;
      const unsubscribe = provider.onDidChange?.((parentIds) => refresh(parentIds));
      refresh();
      return () => {
        connected = false;
        unsubscribe?.();
        const open = [...loads];
        loads.clear();
        for (const [id, controller] of open) {
          controller.abort();
          wake(id);
        }
      };
    },
    setExpanded(ids) {
      const added = ids.filter((id) => !state.expanded.includes(id));
      set({ expanded: [...new Set(ids)] });
      loadExpanded(added);
    },
    select: (ids) => set({ selected: ids }),
    refresh,
    async reveal(id) {
      await settled(null);
      for (const folder of ancestorsOf(id)) {
        if (!state.items.has(folder)) return false;
        if (!state.expanded.includes(folder)) store.setExpanded([...state.expanded, folder]);
        await settled(folder);
      }
      if (!state.items.has(id)) return false;
      store.select([id]);
      return true;
    },
    startRename(id) {
      if (provider.rename && state.items.has(id) && !state.pending.has(id)) set({ renaming: id, problem: null });
    },
    cancelRename: () => set({ renaming: null }),
    validateName: (id, name) => provider.validateName?.(id, name.trim()) ?? null,
    async rename(id, raw) {
      const item = state.items.get(id);
      const name = raw.trim();
      if (state.renaming === id) set({ renaming: null });
      if (!item || !provider.rename || state.pending.has(id)) return false;
      if (name === item.label) return true;
      const invalid = store.validateName(id, name);
      if (invalid) {
        set({ problem: invalid });
        return false;
      }
      return mutate(new Map([[id, name]]), [item.parentId], () => provider.rename!(id, name));
    },
    canMove(ids, targetId) {
      if (!provider.move || ids.length === 0) return false;
      if (targetId !== null && !state.items.get(targetId)?.isFolder) return false;
      for (let id: FolderId | undefined = targetId; id; id = state.items.get(id)?.parentId) if (ids.includes(id)) return false;
      const moving = ids.filter((id) => state.items.has(id));
      if (moving.length !== ids.length || moving.some((id) => state.pending.has(id))) return false;
      if (moving.every((id) => state.items.get(id)!.parentId === targetId)) return false;
      return provider.canMove?.(ids, targetId) ?? true;
    },
    async move(ids, targetId) {
      // 폴더와 그 안의 항목을 함께 골랐으면 폴더만 옮긴다
      const insideAnother = (id: string) => ids.some((other) => other !== id && ancestorsOf(id).includes(other));
      const roots = ids.filter((id) => !insideAnother(id) && state.items.get(id)?.parentId !== targetId);
      if (!store.canMove(roots, targetId)) return false;
      const labels = new Map(roots.map((id) => [id, state.items.get(id)!.label]));
      const affected = new Set([targetId, ...roots.map((id) => state.items.get(id)!.parentId)]);
      return mutate(labels, [...affected], () => provider.move!(roots, targetId), (map) => {
        reparent(roots.map(map), targetId === null ? null : map(targetId));
      });
    },
    dismissProblem: () => set({ problem: null }),
  };
  return store;
}
