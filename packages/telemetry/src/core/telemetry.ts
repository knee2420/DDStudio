import { trace, type ContextManager, type TracerProvider as TracerProviderApi } from '@opentelemetry/api';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { ParentBasedSampler, StackContextManager, TraceIdRatioBasedSampler, TracerProvider } from '@opentelemetry/sdk-trace';
import { TelemetryRecord, type Level } from '../contract/records';
import type { Sink, SinkStatus } from '../contract/sink';
import { describeError, isCancelledError } from './errors';
import { Hub } from './hub';
import { createMeasures, type Measures } from './measurement';
import { cleanAttributes, SpanCollector, type RunningSpan } from './spans';

export interface TelemetryOptions {
  /** 이 프로세스의 이름. 예: window, workbench, agent */
  service: string;
  sinks?: readonly Sink[];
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

export interface Telemetry extends Measures {
  readonly service: string;
  readonly log: Logger;
  /** 어느 때의 값. 예: `metric('memory', 120, 'MB')` */
  metric(name: string, value: number, unit?: string, attributes?: Given): void;
  /** 사람이 기능을 썼다 */
  usage(name: string, attributes?: Given): void;
  /** 다른 프로세스가 남긴 것을 받아 여기의 남길 곳에 남긴다. 모양이 틀린 것은 버리고 그 수를 돌려준다 */
  receive(records: unknown): number;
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
  const hub = new Hub();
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
    metric: (name, value, unit = '', attributes) => {
      if (Number.isFinite(value)) hub.push({ kind: 'metric', service, at: Date.now(), name, value, unit, attributes: cleanAttributes(attributes) });
    },
    usage: (name, attributes) => hub.push({ kind: 'usage', service, at: Date.now(), name, attributes: cleanAttributes(attributes) }),
    receive(records) {
      if (!Array.isArray(records)) return 1;
      let refused = 0;
      for (const given of records) {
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
