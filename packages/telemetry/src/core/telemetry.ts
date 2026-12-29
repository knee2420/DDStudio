import { trace, type ContextManager, type TracerProvider as TracerProviderApi } from '@opentelemetry/api';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { ParentBasedSampler, StackContextManager, TraceIdRatioBasedSampler, TracerProvider } from '@opentelemetry/sdk-trace';
import { TelemetryRecord, type IncidentCategory, type Level, type MetricWindow, type ProfileRefRecord } from '../contract/records';
import type { Processor, Sink, SinkStatus } from '../contract/sink';
import { describeError, isCancelledError } from './errors';
import { Hub } from './hub';
import { createMeasures, type Measures } from './measurement';
import { cleanAttributes, SpanCollector, type RunningSpan } from './spans';

export interface TelemetryOptions {
  /** 이 프로세스의 이름. 예: window, workbench, agent */
  service: string;
  sinks?: readonly Sink[];
  /** 남길 곳에 나누기 전에 모든 기록이 한 번 거친다. 가리기와 조건 적기를 여기에 둔다 */
  process?: readonly Processor[];
  /** 걸린 시간을 남길 비율. 0에서 1. 한 흐름은 통째로 남거나 통째로 빠진다 */
  sampleRatio?: number;
  /** 개발자 도구의 Performance 탭에도 이름을 보인다 */
  userTimings?: boolean;
  /**
   * 지금 재고 있는 것을 기억하는 방법. Node에서는 `telemetry/node`의 `asyncContext()`를 넘긴다.
   * 비우면 `await` 뒤에는 잊으므로, 안쪽을 잴 때 받은 `measurement`로 잰다
   */
  context?: ContextManager;
  /** 실패가 아니라 그만둔 것인지. 기본은 AbortError와 code가 cancelled인 것 */
  isCancelled?: (error: unknown) => boolean;
}

type Given = Readonly<Record<string, unknown>>;
export type Logger = Record<Exclude<Level, 'error'>, (message: string, attributes?: Given) => void> & { error: (message: string, error?: unknown, attributes?: Given) => void };

/** 값이 언제의 것이고 얼마나 이어졌는지 */
export interface MetricPlace {
  /** 시작한 때. 비우면 지금 */
  at?: number;
  durationMs?: number;
  window?: MetricWindow;
}

export interface IncidentInput {
  name: string;
  /** 넘은 일이 시작한 때. 비우면 지금 */
  at?: number;
  severity: 'warn' | 'critical';
  category: IncidentCategory;
  value: number;
  threshold: number;
  unit?: string;
  traceIds?: readonly string[];
  topContributors?: readonly { name: string; value: number; unit: string }[];
  attributes?: Given;
}

export interface ProfileInput {
  name: string;
  profileKind: ProfileRefRecord['profileKind'];
  path: string;
  durationMs: number;
  bytes: number;
  attributes?: Given;
}

export interface ReceiveOptions {
  /** 내부 IPC처럼 이미 검증된 경로면 레코드당 Zod 재검사를 생략하고 모양만 빠르게 확인한다 */
  trusted?: boolean;
}

export interface Telemetry extends Measures {
  readonly service: string;
  readonly log: Logger;
  /** 어느 때의 값. 예: `metric('memory', 120, 'MB')` */
  metric(name: string, value: number, unit?: string, attributes?: Given, place?: MetricPlace): void;
  /** 사람이 기능을 썼다 */
  usage(name: string, attributes?: Given): void;
  /** 기준을 넘은 일을 남긴다 */
  incident(input: IncidentInput): void;
  /** 따로 저장한 파일이 있다고 남긴다 */
  profile(input: ProfileInput): void;
  /** 다른 프로세스가 남긴 것을 받아 여기의 남길 곳에 남긴다. 모양이 틀린 것은 버리고 그 수를 돌려준다 */
  receive(records: unknown, options?: ReceiveOptions): number;
  /** 남길 곳을 더한다. 돌려준 함수로 뺀다 */
  addSink(sink: Sink): () => Promise<void>;
  /** 남길 곳마다 얼마나 쓰고 버렸는지 */
  status(): SinkStatus[];
  /** 아직 끝나지 않은 것 */
  running(): RunningSpan[];
  /** 쌓인 것을 지금 쓴다 */
  flush(): Promise<void>;
  /** 남은 것을 쓰고 닫는다 */
  dispose(): Promise<void>;
  /** 스스로 재는 라이브러리를 이을 때만 쓴다. `telemetry/node`의 `installGlobalTracing`이 쓴다 */
  readonly otel: { readonly tracerProvider: TracerProviderApi; readonly contextManager: ContextManager };
}

export function createTelemetry(options: TelemetryOptions): Telemetry {
  const { service, isCancelled = isCancelledError } = options;
  const hub = new Hub(options.process);
  options.sinks?.forEach((sink) => hub.add(sink));
  const collector = new SpanCollector(service, (record) => hub.push(record), options.userTimings ?? false);
  const tracerProvider = new TracerProvider({
    sampler: new ParentBasedSampler({ root: new TraceIdRatioBasedSampler(options.sampleRatio ?? 1) }),
    spanProcessors: [collector],
    // 긴 글이 통째로 남지 않게 한다
    spanLimits: { attributeValueLengthLimit: 4000 },
  });
  const contexts = (options.context ?? new StackContextManager()).enable();
  const measures = createMeasures({ tracer: tracerProvider.getTracer('telemetry'), contexts, propagator: new W3CTraceContextPropagator(), isCancelled }, () => contexts.active());

  const write = (level: Level, message: string, attributes?: Given, error?: unknown) => {
    const here = trace.getSpanContext(contexts.active());
    hub.push({ kind: 'log', service, at: Date.now(), level, name: message, attributes: cleanAttributes(attributes), error: error === undefined ? null : describeError(error), traceId: here?.traceId ?? null, spanId: here?.spanId ?? null });
    // 곧 꺼질 수 있으니 오류는 바로 쓴다
    if (level === 'error') void hub.flush();
  };

  return {
    ...measures,
    service,
    log: {
      debug: (message, attributes) => write('debug', message, attributes),
      info: (message, attributes) => write('info', message, attributes),
      warn: (message, attributes) => write('warn', message, attributes),
      error: (message, error, attributes) => write('error', message, attributes, error),
    },
    metric: (name, value, unit = '', attributes, { at = Date.now(), durationMs, window } = {}) => {
      if (Number.isFinite(value)) hub.push({ kind: 'metric', service, at, name, value, unit, attributes: cleanAttributes(attributes), ...(durationMs !== undefined && { durationMs }), ...(window && { window }) });
    },
    usage: (name, attributes) => hub.push({ kind: 'usage', service, at: Date.now(), name, attributes: cleanAttributes(attributes) }),
    incident: ({ name, at = Date.now(), severity, category, value, threshold, unit = '', traceIds = [], topContributors = [], attributes }) => {
      if (!Number.isFinite(value) || !Number.isFinite(threshold)) return;
      hub.push({
        kind: 'incident',
        service,
        at,
        name,
        severity,
        category,
        value,
        threshold,
        unit,
        traceIds: [...traceIds],
        topContributors: topContributors.map((item) => ({ ...item })),
        attributes: cleanAttributes(attributes),
      });
    },
    profile: ({ name, profileKind, path, durationMs, bytes, attributes }) => {
      hub.push({ kind: 'profile', service, at: Date.now(), name, profileKind, path, durationMs, bytes, attributes: cleanAttributes(attributes) });
    },
    receive(records, { trusted = false } = {}) {
      if (!Array.isArray(records)) return 1;
      let refused = 0;
      for (const given of records) {
        if (trusted && isFastRecord(given)) {
          hub.push(given);
          continue;
        }
        const parsed = TelemetryRecord.safeParse(given);
        if (parsed.success) hub.push(parsed.data);
        else refused += 1;
      }
      return refused;
    },
    addSink: (sink) => hub.add(sink),
    status: () => hub.status(),
    running: () => collector.running(),
    flush: () => hub.flush(),
    async dispose() {
      await tracerProvider.shutdown();
      contexts.disable();
      await hub.dispose();
    },
    otel: { tracerProvider, contextManager: contexts },
  };
}

const VALID_KINDS = new Set(['span', 'log', 'metric', 'usage', 'incident', 'profile']);
function isFastRecord(given: unknown): given is TelemetryRecord {
  if (typeof given !== 'object' || given === null) return false;
  const candidate = given as Record<string, unknown>;
  return (
    typeof candidate['kind'] === 'string' &&
    VALID_KINDS.has(candidate['kind']) &&
    typeof candidate['service'] === 'string' &&
    typeof candidate['at'] === 'number' &&
    typeof candidate['name'] === 'string' &&
    typeof candidate['attributes'] === 'object' &&
    candidate['attributes'] !== null &&
    (candidate['kind'] !== 'metric' || typeof candidate['value'] === 'number') &&
    (candidate['kind'] !== 'span' || typeof candidate['durationMs'] === 'number')
  );
}
