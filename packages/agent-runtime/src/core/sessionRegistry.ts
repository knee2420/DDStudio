import type {
  PermissionMode,
  RevealHint,
  SessionAnchor,
  SessionEngineSelection,
  SessionLifecycle,
  SessionStatus,
  SessionStatusChangeEvent,
  SessionTabsState,
  SessionView,
} from '../contract/session';

/**
 * 멀티 세션(메인 + 기준점 Anchored 세션) 상태 머신 · 탭/복귀 이력 · 동시실행/대기열 제어 (`ai-kernel/sessionRegistry.ts` 대응).
 * Markdown · Outline · Files 3대 기준점 Surface에 특화되어 있으며 vdoc/vasset/reference 개념을 포함하지 않는다.
 */

export interface SessionRegistryOptions {
  readonly mainKey?: string;
  readonly mainTitle?: string;
  readonly defaultPermissionMode?: PermissionMode;
  readonly defaultEngine?: SessionEngineSelection | null;
  readonly maxConcurrentRuns?: number;
}

export interface SessionRegistry {
  readonly mainKey: string;
  list(): readonly SessionView[];
  get(key: string): SessionView | null;
  tabState(): SessionTabsState;
  isForeground(key: string): boolean;
  /** 새 기준점 세션을 만들거나 기존 기준점에 연결한다 */
  createAnchored(anchor: SessionAnchor, opts?: { readonly title?: string; readonly instruction?: string }): SessionView;
  /** 세션을 앞 탭으로 전환 (읽음 처리 포함) */
  setForeground(key: string): void;
  /** 직전 탭으로 복귀 (`Alt+[`) */
  back(): void;
  /** 탭만 닫는다 (백그라운드 실행은 유지) */
  closeTab(key: string): void;
  /** 기준점 세션 완료 (탭 닫기 + 이력 보존) */
  complete(key: string): void;
  /** 완료된 세션 다시 열기 */
  reopen(key: string): void;
  /** 상태 전이 */
  setStatus(key: string, status: SessionStatus, opts?: { readonly unread?: boolean }): void;
  setLifecycle(key: string, lifecycle: Exclude<SessionLifecycle, 'completed'>): void;
  setReviewCount(key: string, count: number): void;
  setQueuedCount(key: string, count: number): void;
  setPermissionMode(key: string, mode: PermissionMode): void;
  setEngine(key: string, engine: SessionEngineSelection): void;
  markRead(key: string): void;
  /** 파일 이름 변경/이동 시 기준점 경로 자동 추종 */
  remapPath(oldPath: string, newPath: string): void;
  /** 백그라운드 세션의 지연 화면 이동 힌트 등록/소비 */
  addRevealHint(key: string, hint: RevealHint): void;
  takeRevealHints(key: string): readonly RevealHint[];
  runningCount(): number;
  attentionCount(): number;
  onStatus(listener: (event: SessionStatusChangeEvent) => void): () => void;
  subscribe(listener: () => void): () => void;
}

export function formatAnchorLabel(path: string, count: number, unitName: string): string {
  const name = path.split('/').pop() || path;
  return count > 1 ? `${name} · ${unitName} ${count}개` : `${name} · ${unitName}`;
}

export function createSessionRegistry(options: SessionRegistryOptions = {}): SessionRegistry {
  const mainKey = options.mainKey ?? 'workspace:main';
  const defaultMode: PermissionMode = options.defaultPermissionMode ?? 'auto-stage';
  const defaultEngine = options.defaultEngine ?? null;

  const nowIso = () => new Date().toISOString();
  const entries = new Map<string, SessionView>();
  const revealHints = new Map<string, RevealHint[]>();
  const openTabs: string[] = [mainKey];
  const backStack: string[] = [];
  let foreground = mainKey;
  let seq = 0;

  const listeners = new Set<() => void>();
  const statusListeners = new Set<(ev: SessionStatusChangeEvent) => void>();

  const notify = () => {
    for (const l of listeners) l();
  };

  entries.set(mainKey, {
    key: mainKey,
    kind: 'main',
    title: options.mainTitle ?? '메인',
    anchor: null,
    status: 'idle',
    lifecycle: 'active',
    permissionMode: defaultMode,
    engine: defaultEngine,
    unread: false,
    reviewCount: 0,
    queuedCount: 0,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  });

  const patch = (key: string, partial: Partial<SessionView>): SessionView | null => {
    const prev = entries.get(key);
    if (!prev) return null;
    const next: SessionView = { ...prev, ...partial, updatedAt: nowIso() };
    entries.set(key, next);
    if (partial.status && partial.status !== prev.status) {
      const ev: SessionStatusChangeEvent = { key, prevStatus: prev.status, nextStatus: partial.status, view: next };
      for (const l of statusListeners) l(ev);
    }
    notify();
    return next;
  };

  const setForeground = (key: string) => {
    if (!entries.has(key)) return;
    if (!openTabs.includes(key)) openTabs.push(key);
    if (foreground !== key) {
      backStack.push(foreground);
      if (backStack.length > 30) backStack.shift();
      foreground = key;
    }
    const cur = entries.get(key);
    if (cur?.unread) {
      entries.set(key, { ...cur, unread: false, updatedAt: nowIso() });
    }
    notify();
  };

  return {
    mainKey,

    list: () => [...entries.values()],
    get: (key) => entries.get(key) ?? null,
    isForeground: (key) => foreground === key,

    tabState: () => ({
      foreground,
      tabs: [...openTabs],
      canGoBack: backStack.length > 0,
    }),

    createAnchored(anchor, opts) {
      seq += 1;
      const key = `anchored:${anchor.surface}:${seq}`;
      const ts = nowIso();
      const title = opts?.title?.trim() || opts?.instruction?.trim().slice(0, 28) || anchor.label;
      const view: SessionView = {
        key,
        kind: 'anchored',
        title,
        instruction: opts?.instruction,
        anchor,
        status: 'idle',
        lifecycle: 'active',
        permissionMode: defaultMode,
        engine: defaultEngine,
        unread: false,
        reviewCount: 0,
        queuedCount: 0,
        createdAt: ts,
        updatedAt: ts,
      };
      entries.set(key, view);
      notify();
      return view;
    },

    setForeground,

    back() {
      while (backStack.length > 0) {
        const prev = backStack.pop()!;
        if (entries.has(prev) && prev !== foreground) {
          if (!openTabs.includes(prev)) openTabs.push(prev);
          foreground = prev;
          const cur = entries.get(prev);
          if (cur?.unread) entries.set(prev, { ...cur, unread: false, updatedAt: nowIso() });
          notify();
          return;
        }
      }
    },

    closeTab(key) {
      if (key === mainKey) return;
      const idx = openTabs.indexOf(key);
      if (idx < 0) return;
      openTabs.splice(idx, 1);
      if (foreground === key) {
        foreground = openTabs[Math.max(0, idx - 1)] ?? mainKey;
      }
      notify();
    },

    complete(key) {
      if (key === mainKey) return;
      const cur = entries.get(key);
      if (!cur) return;
      entries.set(key, {
        ...cur,
        lifecycle: 'completed',
        status: cur.status === 'running' || cur.status === 'queued' ? 'interrupted' : 'idle',
        unread: false,
        completedAt: nowIso(),
        updatedAt: nowIso(),
      });
      const idx = openTabs.indexOf(key);
      if (idx >= 0) openTabs.splice(idx, 1);
      if (foreground === key) foreground = mainKey;
      notify();
    },

    reopen(key) {
      const cur = entries.get(key);
      if (!cur) return;
      if (cur.lifecycle === 'completed') {
        entries.set(key, { ...cur, lifecycle: 'active', completedAt: undefined, updatedAt: nowIso() });
      }
      setForeground(key);
    },

    setStatus(key, status, opts) {
      const cur = entries.get(key);
      if (!cur) return;
      const autoUnread =
        opts?.unread ??
        (foreground !== key && (status === 'needs_review' || status === 'awaiting_approval' || status === 'error' || (cur.status === 'running' && status === 'idle')));
      patch(key, { status, unread: autoUnread ? true : cur.unread });
    },

    setLifecycle(key, lifecycle) {
      patch(key, { lifecycle });
    },

    setReviewCount(key, count) {
      const cur = entries.get(key);
      if (!cur) return;
      const nextStatus: SessionStatus = count > 0 && cur.status === 'idle' ? 'needs_review' : count === 0 && cur.status === 'needs_review' ? 'idle' : cur.status;
      patch(key, { reviewCount: Math.max(0, count), status: nextStatus });
    },

    setQueuedCount(key, count) {
      patch(key, { queuedCount: Math.max(0, count) });
    },

    setPermissionMode(key, mode) {
      patch(key, { permissionMode: mode });
    },

    setEngine(key, engine) {
      patch(key, { engine });
    },

    markRead(key) {
      const cur = entries.get(key);
      if (cur?.unread) patch(key, { unread: false });
    },

    remapPath(oldPath, newPath) {
      let changed = false;
      const move = (p: string) => (p === oldPath ? newPath : p.startsWith(`${oldPath}/`) ? newPath + p.slice(oldPath.length) : p);
      for (const [key, view] of entries.entries()) {
        if (!view.anchor) continue;
        const nextPath = move(view.anchor.path);
        const nextItems = view.anchor.surface === 'files' ? view.anchor.itemIds.map(move) : view.anchor.itemIds;
        if (nextPath !== view.anchor.path || nextItems.some((id, i) => id !== view.anchor!.itemIds[i])) {
          const unit = view.anchor.surface === 'outline' ? '불릿' : view.anchor.surface === 'markdown' ? '구간' : '파일';
          entries.set(key, {
            ...view,
            anchor: { ...view.anchor, path: nextPath, itemIds: nextItems, label: formatAnchorLabel(nextPath, nextItems.length, unit) },
            updatedAt: nowIso(),
          });
          changed = true;
        }
      }
      if (changed) notify();
    },

    addRevealHint(key, hint) {
      const list = revealHints.get(key) ?? [];
      list.push(hint);
      revealHints.set(key, list);
    },

    takeRevealHints(key) {
      const list = revealHints.get(key) ?? [];
      revealHints.delete(key);
      return list;
    },

    runningCount: () => [...entries.values()].filter((v) => v.status === 'running' || v.status === 'queued').length,
    attentionCount: () =>
      [...entries.values()].filter(
        (v) => v.lifecycle !== 'completed' && (v.status === 'awaiting_approval' || v.status === 'needs_review' || v.status === 'error' || v.unread),
      ).length,

    onStatus(listener) {
      statusListeners.add(listener);
      return () => void statusListeners.delete(listener);
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
