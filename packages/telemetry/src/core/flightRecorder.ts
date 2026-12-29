import type { SpanRecord, TelemetryRecord } from '../contract/records';
import type { Sink } from '../contract/sink';

export interface FlightRecorderOptions {
  id?: string;
  /** 들고 있을 시간. 기본 30초 */
  windowMs?: number;
  /** 들고 있을 개수. 기본 4000 */
  maxRecords?: number;
}

/** 어느 때의 앞뒤 기록 묶음. 요약은 읽는 쪽이 `records`에서 낸다 */
export interface FlightBundle {
  schemaVersion: 2;
  capturedAt: number;
  windowMs: number;
  reason: string;
  records: readonly TelemetryRecord[];
}

export interface FlightRecorder {
  readonly sink: Sink;
  /** 지금 들고 있는 것 */
  recent(): readonly TelemetryRecord[];
  /** 그 시간과 겹쳐 돈 일. 시작과 끝이 비슷할수록 앞이다. 내내 켜져 있던 긴 일은 뒤로 간다 */
  during(from: number, to: number): { span: SpanRecord; overlapMs: number }[];
  snapshot(reason: string): FlightBundle;
}

const endOf = (record: TelemetryRecord) => record.at + ('durationMs' in record ? (record.durationMs ?? 0) : 0);

/**
 * 최근 것만 메모리에 두었다가, 일이 생기면 그 앞뒤를 꺼낸다.
 * 가리지 않은 것이 섞이지 않게, 가리기는 `createTelemetry`의 `process`에서 먼저 한다
 */
export function createFlightRecorder({ id = 'flight-recorder', windowMs = 30_000, maxRecords = 4000 }: FlightRecorderOptions = {}): FlightRecorder {
  let ring: TelemetryRecord[] = [];
  const recent = () => {
    const from = Date.now() - windowMs;
    return ring.slice(-maxRecords).filter((record) => endOf(record) >= from);
  };
  return {
    sink: {
      id,
      flushMs: 0,
      write(records) {
        ring.push(...records);
        // 올 때마다 옮겨 담으면 재는 일이 무거워진다. 두 배가 되면 한 번에 덜어 낸다
        if (ring.length >= maxRecords * 2) ring = ring.slice(-maxRecords);
      },
    },
    recent,
    during: (from, to) =>
      recent()
        .flatMap((span) => (span.kind === 'span' ? [{ span, overlapMs: Math.min(to, span.at + span.durationMs) - Math.max(from, span.at) }] : []))
        .filter(({ overlapMs }) => overlapMs > 0)
        .map((found) => ({ ...found, fit: found.overlapMs / (to - from + found.span.durationMs - found.overlapMs) }))
        .sort((a, b) => b.fit - a.fit)
        .map(({ span, overlapMs }) => ({ span, overlapMs })),
    snapshot: (reason) => ({ schemaVersion: 2, capturedAt: Date.now(), windowMs, reason, records: recent() }),
  };
}
