import type { SpanRecord, TelemetryRecord } from '../contract/records';
import { groupBy } from './groupBy';

const isSpan = (record: TelemetryRecord): record is SpanRecord => record.kind === 'span';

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
