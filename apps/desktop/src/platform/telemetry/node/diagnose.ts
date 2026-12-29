import { createSignalLookup, judge, type MetricRecord, type TelemetryRecord } from 'telemetry';
import { APP_SIGNALS } from '../common/signals';
import type { Diagnostics } from '../common/telemetry';

/** 이보다 오래된 그리기는 「요즘」이 아니다 */
const FRESH_MS = 10_000;

const signalOf = createSignalLookup(APP_SIGNALS);
const levelOf = ({ name, value }: MetricRecord) => {
  const signal = signalOf('metric', name);
  return signal ? judge(signal, value) : null;
};

/** 최근 기록에서 진단 창에 보일 것을 뽑는다 */
export function diagnose(records: readonly TelemetryRecord[], now = Date.now()): Pick<Diagnostics, 'frames' | 'heapMB' | 'domNodes' | 'regions' | 'incidents'> {
  const metrics = records.filter((record): record is MetricRecord => record.kind === 'metric');
  const last = (name: string) => metrics.findLast((metric) => metric.name === name);
  const isFresh = ({ at, durationMs = 0 }: TelemetryRecord & { durationMs?: number }) => now - (at + durationMs) < FRESH_MS;
  const [fps, frame] = [last('render.fps'), last('render.frame_ms')];
  const regions = new Map<string, Diagnostics['regions'][number]>();
  for (const { name, attributes, window } of metrics.filter(isFresh)) {
    if (name !== 'render.commit_ms' || !window) continue;
    const id = String(attributes['id']);
    const before = regions.get(id) ?? { id, commits: 0, p95Ms: 0, maxMs: 0, totalMs: 0 };
    regions.set(id, { id, commits: before.commits + window.count, p95Ms: Math.max(before.p95Ms, window.p95), maxMs: Math.max(before.maxMs, window.max), totalMs: before.totalMs + window.sum });
  }
  return {
    frames: fps && frame && isFresh(fps) ? { fps: fps.value, fpsLevel: levelOf(fps), p95Ms: frame.value, p95Level: levelOf(frame), late: Number(fps.attributes['late']), missed: Number(fps.attributes['missed']) } : null,
    heapMB: last('render.heap_mb')?.value ?? null,
    domNodes: last('render.dom_nodes')?.value ?? null,
    regions: [...regions.values()].sort((a, b) => b.totalMs - a.totalMs).slice(0, 6),
    incidents: records.flatMap((record) => (record.kind === 'incident' ? [{ at: record.at, name: record.name, severity: record.severity, value: record.value, unit: record.unit }] : [])).slice(-10).reverse(),
  };
}
