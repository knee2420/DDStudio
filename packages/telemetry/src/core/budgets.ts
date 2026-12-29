import type { Attributes, MetricRecord, SpanRecord, TelemetryRecord } from '../contract/records';
import { createSignalLookup, type Budget, type Signal } from '../contract/signals';
import type { Sink } from '../contract/sink';
import type { IncidentInput, Telemetry } from './telemetry';

type Measured = MetricRecord | SpanRecord;
export type Contributor = { name: string; value: number; unit: string };

export interface BudgetWatcherOptions {
  signals: readonly Signal[];
  id?: string;
  /** 같은 것을 다시 알리는 가장 짧은 간격. 기본 5000. 더 심해진 것은 기다리지 않는다 */
  cooldownMs?: number;
  /** 그 시간에 무엇이 돌고 있었는지. 비행기록이 답한다 */
  explain?: (record: Measured) => readonly Contributor[];
  onIncident?: (incident: IncidentInput) => void;
}

interface Series {
  streak: number;
  firedAt: number;
  isCritical: boolean;
  /** 간격 때문에 알리지 않고 넘긴 수 */
  held: number;
}

const valueOf = (record: Measured, stat: Budget['stat']): number =>
  record.kind === 'span' ? record.durationMs : stat === 'max' ? (record.window?.max ?? record.value) : record.value;
const short = (value: number) => Number(value.toFixed(2));

/** 기준과 견준다. 진단 창의 색과 사건이 같은 잣대를 쓴다 */
export function judge({ budget, worse }: Signal, value: number): 'warn' | 'critical' | null {
  if (!budget) return null;
  const isOver = (limit: number) => (worse === 'low' ? value <= limit : value >= limit);
  return isOver(budget.critical) ? 'critical' : isOver(budget.warn) ? 'warn' : null;
}

/**
 * 들어오는 값을 등록표의 기준과 견줘, 넘으면 사건으로 남긴다.
 * 모든 기록이 모이는 한 곳에만 단다. 두 곳에 달면 한 일이 두 번 남는다
 */
export function createBudgetWatcher(telemetry: Pick<Telemetry, 'incident'>, { signals, id = 'budgets', cooldownMs = 5000, explain, onIncident }: BudgetWatcherOptions): Sink {
  const find = createSignalLookup(signals.filter(({ budget }) => budget));
  const series = new Map<string, Series>();
  const seriesOf = (record: Measured, { per = [] }: Signal): Series => {
    const key = [record.kind, record.service, record.name, ...per.map((name) => String(record.attributes[name]))].join('|');
    let own = series.get(key);
    if (!own) series.set(key, (own = { streak: 0, firedAt: -Infinity, isCritical: false, held: 0 }));
    return own;
  };

  const check = (record: Measured) => {
    const signal = find(record.kind, record.name);
    if (!signal?.budget) return;
    const { warn, critical, stat, category, consecutive = 1 } = signal.budget;
    const value = valueOf(record, stat);
    const severity = judge(signal, value);
    const own = seriesOf(record, signal);
    if (!severity) {
      own.streak = 0;
      return;
    }
    own.streak += 1;
    if (own.streak < consecutive) return;
    const isCritical = severity === 'critical';
    const endedAt = record.at + (record.durationMs ?? 0);
    if (endedAt - own.firedAt < cooldownMs && (own.isCritical || !isCritical)) {
      own.held += 1;
      return;
    }
    const attributes: Attributes = { ...record.attributes, what: signal.what, ...(own.held > 0 && { held: own.held }) };
    Object.assign(own, { firedAt: endedAt, isCritical, held: 0 });
    const incident: IncidentInput = {
      name: record.name,
      at: record.at,
      severity,
      category,
      value: short(value),
      threshold: isCritical ? critical : warn,
      unit: record.kind === 'span' ? 'ms' : record.unit,
      traceIds: record.kind === 'span' ? [record.traceId] : [],
      topContributors: explain?.(record) ?? [],
      attributes,
    };
    telemetry.incident(incident);
    onIncident?.(incident);
  };

  return {
    id,
    kinds: ['metric', 'span'],
    flushMs: 0,
    write: (records: readonly TelemetryRecord[]) => records.forEach((record) => (record.kind === 'metric' || record.kind === 'span') && check(record)),
  };
}
