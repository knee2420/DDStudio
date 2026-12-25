import type { Level, RecordKind, TelemetryRecord } from './records';

/** 남기기 전에 고친다. null이면 버린다 */
export type Processor = (record: TelemetryRecord) => TelemetryRecord | null;

/**
 * 남길 곳 하나. 여러 개를 함께 쓰고, 서로 영향을 주지 않는다.
 * 하나가 느리거나 실패해도 앱과 다른 곳은 기다리지 않는다
 */
export interface Sink {
  readonly id: string;
  /** 받을 종류. 비우면 모두 */
  kinds?: readonly RecordKind[];
  /** 이보다 가벼운 로그는 받지 않는다 */
  minLevel?: Level;
  /** 차례대로 거친다. 가리기나 고르기를 여기에 둔다 */
  process?: readonly Processor[];
  /** 사용자가 동의했는지. 아니면 받지 않고, 쌓아 둔 것도 보내지 않고 버린다 */
  allowed?: () => boolean;
  /** 모았다가 쓰는 간격. 0이면 바로 쓴다. 기본 1000 */
  flushMs?: number;
  /** 한 번에 쓰는 개수. 기본 500 */
  batchSize?: number;
  /** 쓰지 못해 쌓아 두는 개수. 넘으면 오래된 것부터 버린다. 기본 5000 */
  queueSize?: number;
  /** 던지면 나중에 다시 부른다 */
  write(records: readonly TelemetryRecord[]): void | Promise<void>;
  dispose?(): void | Promise<void>;
}

export interface SinkStatus {
  id: string;
  waiting: number;
  written: number;
  /** 자리가 모자라거나 동의를 거두어 버린 개수 */
  dropped: number;
  lastError: string | null;
}
