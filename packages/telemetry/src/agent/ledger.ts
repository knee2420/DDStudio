/**
 * 에이전트 실행 비용 · 토큰 · 실패코드 정본 원장 (`agent-core/runtime/LedgerPort` 대응).
 */

export interface AgentLedgerCost {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cachedTokens?: number;
  readonly costUsd: number;
}

export interface AgentLedgerEntry {
  readonly id: string;
  readonly recordedAt: string;
  readonly runId: string;
  readonly taskName: string;
  readonly provider: string;
  readonly model: string;
  readonly status: 'SUCCESS' | 'FAILED' | 'CANCELLED' | 'WAITING';
  readonly failureCode?: string | null;
  readonly durationSeconds: number;
  readonly cost: AgentLedgerCost;
  readonly docId?: string | null;
}

export interface AgentLedgerBucket {
  readonly key: string;
  readonly runs: number;
  readonly successes: number;
  readonly failures: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cachedTokens: number;
  readonly costUsd: number;
  readonly totalDurationSeconds: number;
}

export interface AgentLedgerTotals {
  readonly runs: number;
  readonly successes: number;
  readonly failures: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cachedTokens: number;
  readonly costUsd: number;
}

export interface AgentLedger {
  record(entry: Omit<AgentLedgerEntry, 'id' | 'recordedAt'> & { id?: string; recordedAt?: string }): AgentLedgerEntry;
  entries(): readonly AgentLedgerEntry[];
  summarizeBy(dimension: 'provider' | 'model' | 'taskName'): readonly AgentLedgerBucket[];
  totals(): AgentLedgerTotals;
  clear(): void;
  subscribe(listener: () => void): () => void;
}

export function createAgentLedger(): AgentLedger {
  const list: AgentLedgerEntry[] = [];
  const listeners = new Set<() => void>();
  let seq = 0;

  const notify = () => {
    for (const l of listeners) l();
  };

  return {
    record(input) {
      seq += 1;
      const entry: AgentLedgerEntry = {
        ...input,
        id: input.id ?? `led-${seq}`,
        recordedAt: input.recordedAt ?? new Date().toISOString(),
      };
      list.push(entry);
      notify();
      return entry;
    },

    entries: () => [...list],

    summarizeBy(dimension) {
      const buckets = new Map<string, AgentLedgerBucket>();
      for (const e of list) {
        const key = e[dimension] || 'unknown';
        const cur = buckets.get(key) ?? {
          key,
          runs: 0,
          successes: 0,
          failures: 0,
          inputTokens: 0,
          outputTokens: 0,
          cachedTokens: 0,
          costUsd: 0,
          totalDurationSeconds: 0,
        };
        buckets.set(key, {
          key,
          runs: cur.runs + 1,
          successes: cur.successes + (e.status === 'SUCCESS' ? 1 : 0),
          failures: cur.failures + (e.status === 'FAILED' ? 1 : 0),
          inputTokens: cur.inputTokens + e.cost.inputTokens,
          outputTokens: cur.outputTokens + e.cost.outputTokens,
          cachedTokens: cur.cachedTokens + (e.cost.cachedTokens ?? 0),
          costUsd: Math.round((cur.costUsd + e.cost.costUsd) * 100_000) / 100_000,
          totalDurationSeconds: Math.round((cur.totalDurationSeconds + e.durationSeconds) * 1000) / 1000,
        });
      }
      return [...buckets.values()].sort((a, b) => b.costUsd - a.costUsd || b.runs - a.runs);
    },

    totals() {
      let successes = 0;
      let failures = 0;
      let inputTokens = 0;
      let outputTokens = 0;
      let cachedTokens = 0;
      let costUsd = 0;
      for (const e of list) {
        if (e.status === 'SUCCESS') successes += 1;
        else if (e.status === 'FAILED') failures += 1;
        inputTokens += e.cost.inputTokens;
        outputTokens += e.cost.outputTokens;
        cachedTokens += e.cost.cachedTokens ?? 0;
        costUsd += e.cost.costUsd;
      }
      return {
        runs: list.length,
        successes,
        failures,
        inputTokens,
        outputTokens,
        cachedTokens,
        costUsd: Math.round(costUsd * 100_000) / 100_000,
      };
    },

    clear() {
      list.length = 0;
      notify();
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
