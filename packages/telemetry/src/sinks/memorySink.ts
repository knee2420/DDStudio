import type { TelemetryRecord } from '../contract/records';
import type { Sink } from '../contract/sink';

export interface MemorySink extends Sink {
  /** 바뀔 때마다 새 배열이다. React의 useSyncExternalStore에 그대로 쓴다 */
  getRecords(): readonly TelemetryRecord[];
  subscribe(listener: () => void): () => void;
  clear(): void;
}

/** 최근 것만 메모리에 둔다. 화면에 보이거나 시험할 때 쓴다 */
export function createMemorySink({ limit = 5000, ...sink }: { limit?: number } & Partial<Omit<Sink, 'write' | 'dispose'>> = {}): MemorySink {
  let records: readonly TelemetryRecord[] = [];
  const listeners = new Set<() => void>();
  const change = (next: readonly TelemetryRecord[]) => {
    records = next;
    listeners.forEach((listener) => listener());
  };
  return {
    id: 'memory',
    flushMs: 0,
    ...sink,
    write: (added) => change([...records, ...added].slice(-limit)),
    getRecords: () => records,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    clear: () => change([]),
  };
}
