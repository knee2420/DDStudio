import type { Attributes, Level, LogRecord, SpanRecord, TelemetryRecord } from '../contract/records';
import type { Sink } from '../contract/sink';
import { groupBy } from '../core/groupBy';

export interface OtlpSinkOptions extends Partial<Omit<Sink, 'write' | 'dispose' | 'kinds'>> {
  /** 받는 프로그램의 주소. Jaeger를 이 컴퓨터에서 돌리면 http://localhost:4318 */
  url: string;
  headers?: Record<string, string>;
  /** 받는 쪽이 로그를 모르면(Jaeger) ['span']만 적는다 */
  kinds?: readonly ('span' | 'log')[];
  timeoutMs?: number;
}

const SEVERITY: Record<Level, number> = { debug: 5, info: 9, warn: 13, error: 17 };
const nanos = (ms: number) => String(BigInt(Math.round(ms * 1000)) * 1000n);
const value = (given: Attributes[string]): object => {
  if (Array.isArray(given)) return { arrayValue: { values: given.map(value) } };
  if (typeof given === 'number') return Number.isInteger(given) ? { intValue: given } : { doubleValue: given };
  return typeof given === 'boolean' ? { boolValue: given } : { stringValue: given };
};
const pairs = (attributes: Attributes) => Object.entries(attributes).map(([key, given]) => ({ key, value: value(given) }));
const exception = ({ error }: SpanRecord | LogRecord): Attributes => (error ? { 'exception.type': error.type, 'exception.message': error.message, ...(error.stack !== null && { 'exception.stacktrace': error.stack }) } : {});

const spanOf = (span: SpanRecord) => ({
  traceId: span.traceId,
  spanId: span.spanId,
  ...(span.parentId !== null && { parentSpanId: span.parentId }),
  name: span.name,
  kind: 1,
  startTimeUnixNano: nanos(span.at),
  endTimeUnixNano: nanos(span.at + span.durationMs),
  attributes: pairs({ ...span.attributes, ...(span.status === 'cancelled' && { cancelled: true }) }),
  events: [...span.events.map((event) => ({ name: event.name, timeUnixNano: nanos(event.at), attributes: pairs(event.attributes) })), ...(span.error ? [{ name: 'exception', timeUnixNano: nanos(span.at + span.durationMs), attributes: pairs(exception(span)) }] : [])],
  status: span.status === 'error' ? { code: 2, message: span.error?.message ?? '' } : {},
});
const logOf = (log: LogRecord) => ({
  timeUnixNano: nanos(log.at),
  severityNumber: SEVERITY[log.level],
  severityText: log.level.toUpperCase(),
  body: { stringValue: log.name },
  attributes: pairs({ ...log.attributes, ...exception(log) }),
  ...(log.traceId !== null && { traceId: log.traceId }),
  ...(log.spanId !== null && { spanId: log.spanId }),
});

/** 남긴 곳(service)과 잰 쪽(scope)마다 묶는다 */
const grouped = <R extends TelemetryRecord>(records: readonly R[], scopeOf: (record: R) => string, scopesName: string, itemsName: string, item: (record: R) => object) =>
  [...groupBy(records, (record) => record.service)].map(([service, own]) => ({
    resource: { attributes: pairs({ 'service.name': service }) },
    [scopesName]: [...groupBy(own, scopeOf)].map(([name, items]) => ({ scope: { name }, [itemsName]: items.map(item) })),
  }));

export const toOtlpTraces = (spans: readonly SpanRecord[]) => ({ resourceSpans: grouped(spans, (span) => span.scope, 'scopeSpans', 'spans', spanOf) });
export const toOtlpLogs = (logs: readonly LogRecord[]) => ({ resourceLogs: grouped(logs, () => 'telemetry', 'scopeLogs', 'logRecords', logOf) });

/** OpenTelemetry를 받는 프로그램으로 보낸다 (OTLP/HTTP JSON). Jaeger, Langfuse처럼 받는 곳이 바뀌어도 주소만 바꾼다 */
export function createOtlpSink({ url, headers, timeoutMs = 10_000, kinds = ['span', 'log'], ...sink }: OtlpSinkOptions): Sink {
  const post = async (path: string, body: object) => {
    const response = await fetch(`${url.replace(/\/$/, '')}/v1/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) throw new Error(`OTLP ${path}: ${response.status}`);
  };
  return {
    id: 'otlp',
    ...sink,
    kinds,
    async write(records) {
      const spans = records.filter((record) => record.kind === 'span');
      const logs = records.filter((record) => record.kind === 'log');
      await Promise.all([spans.length > 0 && post('traces', toOtlpTraces(spans)), logs.length > 0 && post('logs', toOtlpLogs(logs))]);
    },
  };
}
