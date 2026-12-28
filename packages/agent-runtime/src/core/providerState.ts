import type { ProviderBlockEntry } from '../contract/run';

/**
 * 공급자의 일시적 차단 상태를 기억하고 자동 복구 시각을 관리 (`agent-core/llm/provider_state.py` 대응).
 * - `"Resets in 41h41m40s"` / `"resets in 12m"` 패턴 자동 파싱
 * - 선택적 영속 저장소(localStorage / 파일 어댑터) 연결 가능
 */

const RESET_PATTERN = /resets?\s+in\s+(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?\s*(?:(\d+)\s*s)?/i;
const DEFAULT_BLOCK_MS = 15 * 60 * 1000;

export function parseResetAfterMs(message?: string | null): number | null {
  if (!message) return null;
  const match = RESET_PATTERN.exec(message);
  if (!match || (!match[1] && !match[2] && !match[3])) return null;
  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = match[2] ? Number(match[2]) : 0;
  const seconds = match[3] ? Number(match[3]) : 0;
  return (hours * 3600 + minutes * 60 + seconds) * 1000;
}

export function formatRemainingTime(untilIso: string, nowMs = Date.now()): string {
  const sec = Math.max(0, Math.floor((Date.parse(untilIso) - nowMs) / 1000));
  const hours = Math.floor(sec / 3600);
  const minutes = Math.floor((sec % 3600) / 60);
  if (hours > 0) return `약 ${hours}시간 ${minutes}분 뒤`;
  if (minutes > 0) return `약 ${minutes}분 뒤`;
  return '곧';
}

export interface ProviderStatePersistence {
  load(): Record<string, ProviderBlockEntry>;
  save(entries: Record<string, ProviderBlockEntry>): void;
}

export interface ProviderStateStore {
  blockedUntil(providerId: string, nowMs?: number): string | null;
  blockReason(providerId: string, nowMs?: number): string | null;
  isBlocked(providerId: string, nowMs?: number): boolean;
  block(providerId: string, opts: { readonly reason: string; readonly message?: string; readonly durationMs?: number }): ProviderBlockEntry;
  clear(providerId: string): void;
  recordSuccess(providerId: string): void;
  recordFailure(providerId: string, opts: { readonly code: string; readonly message?: string; readonly durationMs?: number }): ProviderBlockEntry;
  listBlocked(nowMs?: number): readonly ProviderBlockEntry[];
  subscribe(listener: () => void): () => void;
}

export function createProviderStateStore(persistence?: ProviderStatePersistence): ProviderStateStore {
  const map = new Map<string, ProviderBlockEntry>(Object.entries(persistence?.load() ?? {}));
  const listeners = new Set<() => void>();

  const persist = () => {
    persistence?.save(Object.fromEntries(map.entries()));
    for (const l of listeners) l();
  };

  const getValid = (providerId: string, nowMs = Date.now()): ProviderBlockEntry | null => {
    const entry = map.get(providerId);
    if (!entry) return null;
    const ts = Date.parse(entry.blockedUntil);
    if (Number.isNaN(ts) || ts <= nowMs) {
      map.delete(providerId);
      persist();
      return null;
    }
    return entry;
  };

  const block: ProviderStateStore['block'] = (providerId, { reason, message, durationMs }) => {
    const delta = durationMs ?? parseResetAfterMs(message) ?? DEFAULT_BLOCK_MS;
    const now = Date.now();
    const entry: ProviderBlockEntry = {
      providerId,
      blockedUntil: new Date(now + delta).toISOString(),
      reason,
      recordedAt: new Date(now).toISOString(),
    };
    map.set(providerId, entry);
    persist();
    return entry;
  };

  const clear = (providerId: string) => {
    if (map.delete(providerId)) persist();
  };

  return {
    blockedUntil: (providerId, nowMs) => getValid(providerId, nowMs)?.blockedUntil ?? null,
    blockReason: (providerId, nowMs) => getValid(providerId, nowMs)?.reason ?? null,
    isBlocked: (providerId, nowMs) => getValid(providerId, nowMs) !== null,
    block,
    clear,
    recordSuccess: clear,
    recordFailure: (providerId, { code, message, durationMs }) => block(providerId, { reason: code, message, durationMs }),
    listBlocked(nowMs = Date.now()) {
      const active: ProviderBlockEntry[] = [];
      for (const id of [...map.keys()]) {
        const valid = getValid(id, nowMs);
        if (valid) active.push(valid);
      }
      return active;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
