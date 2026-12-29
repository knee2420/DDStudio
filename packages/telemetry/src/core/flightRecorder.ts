import type { IncidentRecord, TelemetryRecord } from '../contract/records';
import type { Sink } from '../contract/sink';
import { buildTimeline, summarize, summarizeMetrics, type MetricSummary, type NameSummary, type TimelineBucket } from './stats';

export interface FlightRecorderOptions {
  id?: string;
  /** 최근 몇 ms 기록을 메모리에 유지할지. 기본 30초 */
  windowMs?: number;
  /** 메모리 상한 레코드 수. 기본 4000 */
  maxRecords?: number;
}

export interface FlightBundle {
  schemaVersion: 1;
  capturedAt: number;
  windowMs: number;
  reason: string;
  recordCount: number;
  topSpans: NameSummary[];
  topMetrics: MetricSummary[];
  incidents: IncidentRecord[];
  timeline: TimelineBucket[];
  records: TelemetryRecord[];
}

export interface FlightRecorder {
  /** telemetry.addSink(recorder.sink) 또는 sinks 배열에 바로 넣는다 */
  readonly sink: Sink;
  /** 최근 windowMs 동안의 기록을 원형 버퍼에서 스냅샷으로 꺼낸다 */
  snapshot(reason?: string, now?: number): FlightBundle;
  /** 최근 사건 목록만 빠르게 조회 */
  recentIncidents(limit?: number): IncidentRecord[];
  clear(): void;
}

/**
 * 블랙박스 비행기록장치.
 * 평소에는 메모리 링 버퍼에만 초저부하로 보관하다가, 성능 드랍 감지·수동 덤프 시 직전 30초 맥락을 통째로 꺼낸다.
 */
export function createFlightRecorder({ id = 'flight-recorder', windowMs = 30_000, maxRecords = 4_000 }: FlightRecorderOptions = {}): FlightRecorder {
  let ring: TelemetryRecord[] = [];

  const prune = (now: number) => {
    const cutoff = now - windowMs;
    let drop = 0;
    while (drop < ring.length && ring[drop]!.at < cutoff) drop += 1;
    if (ring.length - drop > maxRecords) drop = ring.length - maxRecords;
    if (drop > 0) ring = ring.slice(drop);
  };

  const sink: Sink = {
    id,
    flushMs: 0,
    batchSize: 500,
    write(records) {
      for (const record of records) ring.push(record);
      prune(records.at(-1)?.at ?? Date.now());
    },
  };

  return {
    sink,
    snapshot(reason = 'manual', now = Date.now()) {
      prune(now);
      const records = [...ring];
      const incidents = records.filter((r): r is IncidentRecord => r.kind === 'incident');
      return {
        schemaVersion: 1,
        capturedAt: now,
        windowMs,
        reason,
        recordCount: records.length,
        topSpans: summarize(records).slice(0, 20),
        topMetrics: summarizeMetrics(records).slice(0, 20),
        incidents,
        timeline: buildTimeline(records, 1000),
        records,
      };
    },
    recentIncidents(limit = 20) {
      const list = ring.filter((r): r is IncidentRecord => r.kind === 'incident');
      return list.slice(-limit).reverse();
    },
    clear() {
      ring = [];
    },
  };
}
