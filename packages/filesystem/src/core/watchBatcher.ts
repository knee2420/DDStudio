import { canonicalPathKey, isTempArtifactPath } from './pathGuard';

export type WatchEventKind = 'create' | 'change' | 'delete' | 'rename';
export type WatchEventSource = 'self' | 'external';

export interface FileSystemEvent {
  kind: WatchEventKind;
  path: string;
  oldPath?: string;
  timestamp: number;
  source: WatchEventSource;
}

export type FileSystemListener = (events: FileSystemEvent[]) => void;

export interface WatchBatcherOptions {
  debounceMs?: number;
  selfEchoWindowMs?: number;
  caseInsensitive?: boolean;
}

type TimerHandle = unknown;

interface GlobalTimers {
  setTimeout?: (cb: () => void, ms: number) => TimerHandle;
  clearTimeout?: (id: TimerHandle) => void;
}

export class WatchBatcher {
  private readonly debounceMs: number;
  private readonly selfEchoWindowMs: number;
  private readonly caseInsensitive: boolean;
  private readonly recentSelfWrites = new Map<string, number>();
  private readonly pending = new Map<string, FileSystemEvent>();
  private readonly listeners = new Set<FileSystemListener>();
  private timer: TimerHandle | null = null;

  constructor(options: WatchBatcherOptions = {}) {
    this.debounceMs = options.debounceMs ?? 60;
    this.selfEchoWindowMs = options.selfEchoWindowMs ?? 1500;
    this.caseInsensitive = options.caseInsensitive ?? true;
  }

  markSelfWrite(relPath: string, now = Date.now()): void {
    const key = canonicalPathKey(relPath, this.caseInsensitive);
    this.recentSelfWrites.set(key, now + this.selfEchoWindowMs);
  }

  isSelfWrite(relPath: string, now = Date.now()): boolean {
    const key = canonicalPathKey(relPath, this.caseInsensitive);
    const expiresAt = this.recentSelfWrites.get(key);
    if (expiresAt === undefined) return false;
    if (now > expiresAt) {
      this.recentSelfWrites.delete(key);
      return false;
    }
    return true;
  }

  subscribe(listener: FileSystemListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  pushRaw(event: Omit<FileSystemEvent, 'source' | 'timestamp'> & { source?: WatchEventSource; timestamp?: number }): void {
    if (isTempArtifactPath(event.path)) return;
    const now = event.timestamp ?? Date.now();
    const source: WatchEventSource = event.source ?? (this.isSelfWrite(event.path, now) ? 'self' : 'external');
    const key = canonicalPathKey(event.path, this.caseInsensitive);

    const existing = this.pending.get(key);
    const nextKind: WatchEventKind =
      existing?.kind === 'create' && event.kind === 'change' ? 'create' : event.kind;

    this.pending.set(key, {
      ...event,
      kind: nextKind,
      timestamp: now,
      source,
    });

    const timers = globalThis as unknown as GlobalTimers;
    if (this.debounceMs <= 0 || !timers.setTimeout) {
      this.flush();
      return;
    }
    if (this.timer !== null) timers.clearTimeout?.(this.timer);
    this.timer = timers.setTimeout(() => {
      this.timer = null;
      this.flush();
    }, this.debounceMs);
  }

  flush(): void {
    const timers = globalThis as unknown as GlobalTimers;
    if (this.timer !== null) {
      timers.clearTimeout?.(this.timer);
      this.timer = null;
    }
    if (this.pending.size === 0) return;
    const batch = Array.from(this.pending.values());
    this.pending.clear();
    for (const listener of this.listeners) {
      listener(batch);
    }
  }

  dispose(): void {
    const timers = globalThis as unknown as GlobalTimers;
    if (this.timer !== null) {
      timers.clearTimeout?.(this.timer);
      this.timer = null;
    }
    this.pending.clear();
    this.recentSelfWrites.clear();
    this.listeners.clear();
  }
}
