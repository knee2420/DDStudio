import type { IncidentRecord, TelemetryRecord } from '../contract/records';
import { createSignalLookup, type Signal } from '../contract/signals';
import { summarize, summarizeMetrics, type MetricSummary, type NameSummary } from './stats';

export interface DiffEntry {
  name: string;
  unit: string;
  beforeP95: number;
  afterP95: number;
  delta: number;
  deltaPct: number;
  beforeCount: number;
  afterCount: number;
  status: 'regressed' | 'improved' | 'unchanged';
}

export interface DiffOptions {
  /** 악화/개선 판정 최소 변화율(%). 기본 15% */
  thresholdPct?: number;
  /** 노이즈를 거르기 위한 최소 절대 변화량. 기본 2 */
  minDelta?: number;
  /** 어느 쪽이 나쁜지 아는 등록표. 비우면 모두 클수록 나쁘다 */
  signals?: readonly Signal[];
}

export interface RunDiffReport {
  spans: DiffEntry[];
  metrics: DiffEntry[];
  regressions: DiffEntry[];
  improvements: DiffEntry[];
  beforeIncidents: number;
  afterIncidents: number;
}

function comparePair(
  name: string,
  unit: string,
  beforeVal: number,
  afterVal: number,
  beforeCount: number,
  afterCount: number,
  thresholdPct: number,
  minDelta: number,
  lowerIsWorse: boolean,
): DiffEntry {
  const delta = afterVal - beforeVal;
  const deltaPct = beforeVal === 0 ? (afterVal === 0 ? 0 : 100) : (delta / Math.abs(beforeVal)) * 100;
  const effectiveDelta = lowerIsWorse ? -delta : delta;
  const effectivePct = lowerIsWorse ? -deltaPct : deltaPct;
  let status: DiffEntry['status'] = 'unchanged';
  if (Math.abs(effectiveDelta) >= minDelta && Math.abs(effectivePct) >= thresholdPct) {
    status = effectiveDelta > 0 ? 'regressed' : 'improved';
  }
  return {
    name,
    unit,
    beforeP95: Number(beforeVal.toFixed(2)),
    afterP95: Number(afterVal.toFixed(2)),
    delta: Number(delta.toFixed(2)),
    deltaPct: Number(deltaPct.toFixed(1)),
    beforeCount,
    afterCount,
    status,
  };
}

/** 두 실행(또는 커밋)의 기록을 견주어 회귀(악화)와 개선을 뽑는다 */
export function compareRuns(before: readonly TelemetryRecord[], after: readonly TelemetryRecord[], { thresholdPct = 15, minDelta = 2, signals = [] }: DiffOptions = {}): RunDiffReport {
  const find = createSignalLookup(signals);
  const beforeSpans = new Map<string, NameSummary>(summarize(before).map((s) => [s.name, s]));
  const afterSpans = new Map<string, NameSummary>(summarize(after).map((s) => [s.name, s]));
  const spanNames = new Set([...beforeSpans.keys(), ...afterSpans.keys()]);
  const spans: DiffEntry[] = [...spanNames]
    .map((name) => {
      const b = beforeSpans.get(name);
      const a = afterSpans.get(name);
      return comparePair(name, 'ms', b?.p95Ms ?? 0, a?.p95Ms ?? 0, b?.count ?? 0, a?.count ?? 0, thresholdPct, minDelta, false);
    })
    .sort((a, b) => b.delta - a.delta);

  const beforeMetrics = new Map<string, MetricSummary>(summarizeMetrics(before).map((m) => [m.name, m]));
  const afterMetrics = new Map<string, MetricSummary>(summarizeMetrics(after).map((m) => [m.name, m]));
  const metricNames = new Set([...beforeMetrics.keys(), ...afterMetrics.keys()]);
  const metrics: DiffEntry[] = [...metricNames]
    .map((name) => {
      const b = beforeMetrics.get(name);
      const a = afterMetrics.get(name);
      return comparePair(name, a?.unit ?? b?.unit ?? '', b?.p95 ?? 0, a?.p95 ?? 0, b?.count ?? 0, a?.count ?? 0, thresholdPct, minDelta, find('metric', name)?.worse === 'low');
    })
    .sort((a, b) => Math.abs(b.deltaPct) - Math.abs(a.deltaPct));

  const all = [...spans, ...metrics];
  return {
    spans,
    metrics,
    regressions: all.filter((entry) => entry.status === 'regressed'),
    improvements: all.filter((entry) => entry.status === 'improved'),
    beforeIncidents: before.filter((r): r is IncidentRecord => r.kind === 'incident').length,
    afterIncidents: after.filter((r): r is IncidentRecord => r.kind === 'incident').length,
  };
}
