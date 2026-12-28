import { SpanStatusCode, type HrTime } from '@opentelemetry/api';
import type { ReadableSpan, Span, SpanProcessor } from '@opentelemetry/sdk-trace';
import type { Attributes, ErrorInfo, SpanRecord } from '../contract/records';

export const CANCELLED = 'telemetry.cancelled';
const toMs = ([seconds, nanos]: HrTime) => seconds * 1000 + nanos / 1e6;

/** 비었거나 섞인 값은 뺀다 */
export function cleanAttributes(given: Readonly<Record<string, unknown>> = {}): Attributes {
  const clean: Attributes = {};
  for (const [key, value] of Object.entries(given)) {
    const first = Array.isArray(value) ? value[0] : value;
    const isPlain = typeof first === 'string' || typeof first === 'boolean' || (typeof first === 'number' && Number.isFinite(first));
    if (Array.isArray(value) ? value.length === 0 || (isPlain && value.every((item) => typeof item === typeof first)) : isPlain) clean[key] = value as Attributes[string];
  }
  return clean;
}

function errorOf(span: ReadableSpan): ErrorInfo | null {
  if (span.status.code !== SpanStatusCode.ERROR) return null;
  const thrown = span.events.findLast((event) => event.name === 'exception')?.attributes ?? {};
  return {
    type: String(thrown['exception.type'] ?? span.attributes['error.type'] ?? 'Error'),
    message: String(thrown['exception.message'] ?? span.status.message ?? ''),
    stack: typeof thrown['exception.stacktrace'] === 'string' ? thrown['exception.stacktrace'] : null,
  };
}

export function toRecord(span: ReadableSpan, service: string): SpanRecord {
  const { [CANCELLED]: cancelled, ...attributes } = cleanAttributes(span.attributes);
  const { traceId, spanId } = span.spanContext();
  return {
    kind: 'span',
    service,
    scope: span.instrumentationScope.name,
    name: span.name,
    at: toMs(span.startTime),
    durationMs: toMs(span.duration),
    traceId,
    spanId,
    parentId: span.parentSpanContext?.spanId ?? null,
    status: cancelled ? 'cancelled' : span.status.code === SpanStatusCode.ERROR ? 'error' : 'ok',
    error: errorOf(span),
    attributes,
    events: span.events.filter((event) => event.name !== 'exception').map((event) => ({ name: event.name, at: toMs(event.time), attributes: cleanAttributes(event.attributes) })),
  };
}

export interface RunningSpan {
  name: string;
  spanId: string;
  traceId: string;
  at: number;
}

/** 잰 것이 끝날 때마다 넘겨준다. 라이브러리가 스스로 잰 것도 이곳을 지난다 */
export class SpanCollector implements SpanProcessor {
  private readonly live = new Map<string, RunningSpan & { startedAt: number }>();

  constructor(
    private readonly service: string,
    private readonly onRecord: (record: SpanRecord) => void,
    private readonly userTimings: boolean,
  ) {}

  /** 아직 끝나지 않은 것. 멈춘 것처럼 보일 때 어디에 있는지 본다 */
  running(): RunningSpan[] {
    return [...this.live.values()].map(({ startedAt: _, ...span }) => span);
  }

  onStart(span: Span): void {
    const { spanId, traceId } = span.spanContext();
    const at = toMs(span.startTime);
    // 지난 시각부터 재는 것(`at`)은 그만큼 앞에서 시작한 것으로 보인다
    const late = Date.now() - at;
    this.live.set(spanId, { name: span.name, spanId, traceId, at, startedAt: Math.max(0, performance.now() - (late > 20 ? late : 0)) });
  }
  onEnd(span: ReadableSpan): void {
    const { spanId } = span.spanContext();
    const started = this.live.get(spanId);
    this.live.delete(spanId);
    if (this.userTimings && started) {
      // 개발자 도구의 Performance 탭에 이름이 보인다. 목록에는 쌓아 두지 않는다
      performance.measure(span.name, { start: started.startedAt, end: performance.now() });
      performance.clearMeasures(span.name);
    }
    this.onRecord(toRecord(span, this.service));
  }
  forceFlush = async (): Promise<void> => undefined;
  shutdown = async (): Promise<void> => this.live.clear();
}
