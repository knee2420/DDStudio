import { featurePages, type Feature, type Tester } from 'dev-book/checks';
import { useSyncExternalStore } from 'react';
import { createMemorySink, createTelemetry, type MemorySink, type Sink, type SpanRecord, type Telemetry } from '../src/index';
import { TraceView } from '../src/react';

export interface Demo {
  telemetry: Telemetry;
  memory: MemorySink;
  /** 시험마다 다른 것을 담아 둔다 */
  notes: Record<string, string>;
}
export type T = Tester<Demo>;
export interface TelemetryFeature extends Feature<Demo> {
  sinks?: (demo: { notes: Demo['notes'] }) => Sink[];
}

export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const featurePage = featurePages<Demo, TelemetryFeature>({
  group: '기능과 시험',
  exportPath: 'telemetry',
  setup(feature) {
    const memory = createMemorySink();
    const notes = {};
    return { memory, notes, telemetry: createTelemetry({ service: '화면', userTimings: true, sinks: [memory, ...(feature.sinks?.({ notes }) ?? [])] }) };
  },
  render: (demo) => <LiveTraces memory={demo.memory} />,
  dispose: (demo) => void demo.telemetry.dispose(),
});

export function LiveTraces({ memory }: { memory: MemorySink }) {
  return <TraceView records={useSyncExternalStore(memory.subscribe, memory.getRecords)} />;
}

export const spanOf = (demo: Demo, name: string) => demo.memory.getRecords().find((record): record is SpanRecord => record.kind === 'span' && record.name === name);
/** 막대의 이름들. 들여쓴 만큼 앞에 점을 찍는다 */
export const rows = (t: T) => t.all('.dd-tm-rows .dd-tm-name').map((el) => '·'.repeat(Math.round(parseFloat(el.style.paddingInlineStart || '0') / 14)) + el.textContent).join(' ');
