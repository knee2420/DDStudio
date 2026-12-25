import { createMemorySink, createTelemetry, type LogRecord, type SpanRecord, type TelemetryOptions } from '../src/index';

export function setup(options: Partial<TelemetryOptions> = {}) {
  const memory = createMemorySink();
  const telemetry = createTelemetry({ service: '시험', sinks: [memory], ...options });
  const spans = () => memory.getRecords().filter((record): record is SpanRecord => record.kind === 'span');
  const logs = () => memory.getRecords().filter((record): record is LogRecord => record.kind === 'log');
  const span = (name: string) => {
    const found = spans().find((record) => record.name === name);
    if (!found) throw new Error(`없는 이름: ${name}. 있는 것: ${spans().map((record) => record.name).join(', ')}`);
    return found;
  };
  const pathOf = (own: SpanRecord): string => {
    const parent = spans().find((record) => record.spanId === own.parentId);
    return parent ? `${pathOf(parent)} > ${own.name}` : own.name;
  };
  /** "바깥 > 안" 모양의 경로 */
  const path = (name: string) => pathOf(span(name));
  return { memory, telemetry, spans, logs, span, path, pathOf };
}
export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
