import type { IncidentRecord, MetricRecord, SpanRecord, TelemetryRecord } from '../contract/records';
import { groupBy } from './groupBy';

const isSpan = (record: TelemetryRecord): record is SpanRecord => record.kind === 'span';
const isMetric = (record: TelemetryRecord): record is MetricRecord => record.kind === 'metric';
const isIncident = (record: TelemetryRecord): record is IncidentRecord => record.kind === 'incident';

/** 작은 것부터 줄 세웠을 때 그 자리의 값 */
export function percentile(values: readonly number[], ratio: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * ratio) - 1)]!;
}

export interface NameSummary {
  name: string;
  count: number;
  errors: number;
  medianMs: number;
  p95Ms: number;
  maxMs: number;
  totalMs: number;
}

/** 이름마다 얼마나 걸렸는지. 가장 오래 쓴 것이 앞. 고치기 전과 후를 견줄 때 쓴다 */
export function summarize(records: readonly TelemetryRecord[]): NameSummary[] {
  return [...groupBy(records.filter(isSpan), (span) => span.name)]
    .map(([name, spans]) => {
      const times = spans.map((span) => span.durationMs);
      return { name, count: spans.length, errors: spans.filter((span) => span.status === 'error').length, medianMs: percentile(times, 0.5), p95Ms: percentile(times, 0.95), maxMs: percentile(times, 1), totalMs: times.reduce((sum, ms) => sum + ms, 0) };
    })
    .sort((a, b) => b.totalMs - a.totalMs);
}

export interface SpanNode {
  span: SpanRecord;
  children: SpanNode[];
  /** 안쪽에서 잰 시간을 뺀 것. 겹쳐서 돈 시간은 한 번만 뺀다 */
  ownMs: number;
}
export interface Trace {
  traceId: string;
  at: number;
  durationMs: number;
  /** 부모가 아직 오지 않았거나 빠진 것도 맨 위에 둔다 */
  roots: SpanNode[];
  spanCount: number;
}

/** 겹친 부분을 한 번만 센 시간 */
export function coveredMs(ranges: readonly { at: number; durationMs: number }[]): number {
  let total = 0;
  let end = -Infinity;
  for (const range of [...ranges].sort((a, b) => a.at - b.at)) {
    const to = range.at + range.durationMs;
    if (to > end) total += to - Math.max(end, range.at);
    end = Math.max(end, to);
  }
  return total;
}

/** 한 흐름씩 나무로 묶는다. 새것이 앞 */
export function buildTraces(records: readonly TelemetryRecord[]): Trace[] {
  return [...groupBy(records.filter(isSpan), (span) => span.traceId)]
    .map(([traceId, spans]): Trace => {
      const nodes = new Map(spans.map((span) => [span.spanId, { span, children: [], ownMs: 0 } as SpanNode]));
      const roots: SpanNode[] = [];
      for (const node of nodes.values()) ((node.span.parentId !== null && nodes.get(node.span.parentId)?.children) || roots).push(node);
      const byStart = (a: SpanNode, b: SpanNode) => a.span.at - b.span.at;
      roots.sort(byStart);
      for (const node of nodes.values()) {
        node.children.sort(byStart);
        const { at, durationMs } = node.span;
        const inside = node.children.map(({ span }) => {
          const from = Math.max(at, span.at);
          return { at: from, durationMs: Math.max(0, Math.min(at + durationMs, span.at + span.durationMs) - from) };
        });
        node.ownMs = Math.max(0, durationMs - coveredMs(inside));
      }
      const at = spans.reduce((min, span) => Math.min(min, span.at), Infinity);
      return { traceId, at, durationMs: spans.reduce((max, span) => Math.max(max, span.at + span.durationMs), at) - at, roots, spanCount: nodes.size };
    })
    .sort((a, b) => b.at - a.at);
}

export interface MetricSummary {
  name: string;
  unit: string;
  count: number;
  min: number;
  median: number;
  p95: number;
  max: number;
  avg: number;
  latest: number;
}

/** 개수만큼 무게를 두고 줄 세웠을 때 그 자리의 값 */
function weightedPercentile(values: readonly { value: number; count: number }[], ratio: number): number {
  const sorted = [...values].sort((a, b) => a.value - b.value);
  let left = sorted.reduce((sum, { count }) => sum + count, 0) * ratio;
  return (sorted.find(({ count }) => (left -= count) <= 0) ?? sorted.at(-1))?.value ?? 0;
}

/** 이름마다 분포와 최근 값. 모아서 남긴 것은 모은 개수만큼 센다. 그때의 median과 p95는 묶음끼리 견준 어림값이다 */
export function summarizeMetrics(records: readonly TelemetryRecord[]): MetricSummary[] {
  return [...groupBy(records.filter(isMetric), (metric) => metric.name)]
    .map(([name, list]) => {
      const pick = (of: 'p50' | 'p95' | 'max') => list.map(({ value, window }) => ({ value: window?.[of] ?? value, count: window?.count ?? 1 }));
      const count = list.reduce((total, { window }) => total + (window?.count ?? 1), 0);
      const latest = list.reduce((newest, metric) => (metric.at >= newest.at ? metric : newest));
      return {
        name,
        unit: latest.unit,
        count,
        min: list.reduce((least, { value, window }) => Math.min(least, window?.p50 ?? value), Infinity),
        median: weightedPercentile(pick('p50'), 0.5),
        p95: weightedPercentile(pick('p95'), 0.95),
        max: pick('max').reduce((most, { value }) => Math.max(most, value), -Infinity),
        avg: list.reduce((total, { value, window }) => total + (window?.sum ?? value), 0) / count,
        latest: latest.value,
      };
    })
    .sort((a, b) => b.p95 - a.p95);
}

export interface TimelineBucket {
  at: number;
  endAt: number;
  spans: number;
  errors: number;
  maxSpanMs: number;
  topSpan: string | null;
  longTasks: number;
  maxLongTaskMs: number;
  fps: number | null;
  frameP95Ms: number | null;
  loopLagMs: number | null;
  ipcCount: number;
  heapMB: number | null;
  incidents: number;
}

/** 스팬·메트릭·사건을 같은 시간 눈금(bucketMs)으로 묶어 상관관계를 본다 */
export function buildTimeline(records: readonly TelemetryRecord[], bucketMs = 2000): TimelineBucket[] {
  if (records.length === 0) return [];
  const groups = groupBy(records, (record) => Math.floor(record.at / bucketMs) * bucketMs);
  return [...groups]
    .sort(([a], [b]) => a - b)
    .map(([at, items]): TimelineBucket => {
      let spans = 0;
      let errors = 0;
      let maxSpanMs = 0;
      let topSpan: string | null = null;
      let longTasks = 0;
      let maxLongTaskMs = 0;
      let fps: number | null = null;
      let frameP95Ms: number | null = null;
      let loopLagMs: number | null = null;
      let ipcCount = 0;
      let heapMB: number | null = null;
      let incidents = 0;

      for (const item of items) {
        if (isSpan(item)) {
          spans += 1;
          if (item.status === 'error') errors += 1;
          if (item.name.startsWith('ipc.call.')) ipcCount += 1;
          if (item.durationMs > maxSpanMs) {
            maxSpanMs = item.durationMs;
            topSpan = item.name;
          }
        } else if (isMetric(item)) {
          if (item.name === 'web.long_task') {
            longTasks += 1;
            if (item.value > maxLongTaskMs) maxLongTaskMs = item.value;
          } else if (item.name === 'render.fps') {
            fps = fps === null ? item.value : Math.min(fps, item.value);
          } else if (item.name === 'render.frame_ms') {
            frameP95Ms = frameP95Ms === null ? item.value : Math.max(frameP95Ms, item.value);
          } else if (item.name === 'process.loop_delay_max') {
            loopLagMs = loopLagMs === null ? item.value : Math.max(loopLagMs, item.value);
          } else if (item.name === 'render.heap_mb') {
            heapMB = heapMB === null ? item.value : Math.max(heapMB, item.value);
          }
        } else if (isIncident(item)) {
          incidents += 1;
        }
      }
      return { at, endAt: at + bucketMs, spans, errors, maxSpanMs, topSpan, longTasks, maxLongTaskMs, fps, frameP95Ms, loopLagMs, ipcCount, heapMB, incidents };
    });
}
