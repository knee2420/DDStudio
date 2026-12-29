import { DEFAULT_BUDGETS, type PerformanceBudget } from '../contract/catalog';
import type { TelemetryRecord } from '../contract/records';
import type { Sink } from '../contract/sink';
import type { IncidentInput, Telemetry } from './telemetry';

export interface BudgetWatcherOptions {
  id?: string;
  budgets?: readonly PerformanceBudget[];
  /** 같은 예산 항목의 사건 재발행 최소 간격(ms). 기본 5000ms */
  cooldownMs?: number;
  /** 사건이 발생했을 때 추가 훅 (예: FlightRecorder 자동 덤프) */
  onIncident?: (incident: IncidentInput) => void;
}

const matchesTarget = (pattern: string, name: string): boolean => {
  if (pattern === name) return true;
  if (pattern.endsWith('*')) return name.startsWith(pattern.slice(0, -1));
  return false;
};

const evaluate = (budget: PerformanceBudget, value: number): { severity: 'warn' | 'critical'; threshold: number } | null => {
  if (budget.direction === 'gt') {
    if (value >= budget.critical) return { severity: 'critical', threshold: budget.critical };
    if (value >= budget.warn) return { severity: 'warn', threshold: budget.warn };
    return null;
  }
  if (value <= budget.critical) return { severity: 'critical', threshold: budget.critical };
  if (value <= budget.warn) return { severity: 'warn', threshold: budget.warn };
  return null;
};

/**
 * 들어오는 span/metric을 성능 예산표와 대조해 위반 시 IncidentRecord를 자동 발행한다.
 * 연속 위반 조건과 쿨다운으로 알림 폭주를 막는다.
 */
export function createBudgetWatcher(
  telemetry: Pick<Telemetry, 'incident' | 'running'>,
  { id = 'budget-watcher', budgets = DEFAULT_BUDGETS, cooldownMs = 5_000, onIncident }: BudgetWatcherOptions = {},
): Sink {
  const streaks = new Map<string, number>();
  const lastFired = new Map<string, number>();

  const checkRecord = (record: TelemetryRecord) => {
    if (record.kind !== 'metric' && record.kind !== 'span') return;
    const value = record.kind === 'metric' ? record.value : record.durationMs;
    for (const budget of budgets) {
      if (budget.kind !== record.kind || !matchesTarget(budget.target, record.name)) continue;
      const key = `${budget.kind}:${budget.target}`;
      const hit = evaluate(budget, value);
      if (!hit) {
        streaks.set(key, 0);
        continue;
      }
      const nextStreak = (streaks.get(key) ?? 0) + 1;
      streaks.set(key, nextStreak);
      if (nextStreak < (budget.consecutive ?? 1)) continue;
      const now = record.at;
      const prev = lastFired.get(key) ?? -Infinity;
      if (now - prev < cooldownMs) continue;
      lastFired.set(key, now);

      const live = telemetry.running();
      const traceIds = [...new Set([
        ...(record.kind === 'span' ? [record.traceId] : []),
        ...live.map((span) => span.traceId),
      ])].slice(0, 8);
      const topContributors: { name: string; value: number; unit: string }[] = [
        { name: record.name, value: Number(value.toFixed(2)), unit: budget.unit },
        ...live.slice(0, 4).map((span) => ({ name: span.name, value: Math.max(0, Math.round(now - span.at)), unit: 'ms' })),
      ];
      const incident: IncidentInput = {
        name: `budget.${budget.category}.${record.name}`,
        severity: hit.severity,
        category: budget.category,
        value: Number(value.toFixed(2)),
        threshold: hit.threshold,
        unit: budget.unit,
        traceIds,
        topContributors,
        attributes: {
          budget_target: budget.target,
          description: budget.description,
          ...record.attributes,
        },
      };
      telemetry.incident(incident);
      onIncident?.(incident);
    }
  };

  return {
    id,
    kinds: ['metric', 'span'],
    flushMs: 0,
    write(records) {
      for (const record of records) checkRecord(record);
    },
  };
}
