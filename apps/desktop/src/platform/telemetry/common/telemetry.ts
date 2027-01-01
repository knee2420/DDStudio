// 재지 않는 앱도 이 파일을 읽는다. 재는 도구는 모양(type)만 가져온다
import type { Aggregator, Logger, Measurement, MeasureOptions, Measures, StageLike, Telemetry } from 'telemetry';
import { z } from 'zod';
import { registerSingleton } from '../../instantiation/common/extensions';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import { AppError } from '../../ipc/common/appError';
import { defineNotice, defineRequest, type IpcMeter } from '../../ipc/common/ipc';

/** 파트 하나. 보관 폴더 안에 같은 이름의 폴더가 생긴다 */
interface TelemetryPart {
  /** 파일 하나의 크기. 넘으면 옛 파일로 밀린다 */
  maxMB: number;
  /** 남겨 둘 옛 파일의 개수 */
  keep: number;
}

/**
 * 잰 것을 나누는 파트. 이름의 첫마디가 파트다: `editor.markdown.parse`는 editor.
 * 새 파트는 여기에 한 줄을 더한다. 자주 쌓이는 것은 크게, 드문 것은 작게 오래 남긴다
 */
export const TELEMETRY_PARTS = {
  /** 앱 켜기, 창 뜨기 */
  app: { maxMB: 1, keep: 5 },
  /** 작업 폴더 바꾸기 */
  workspace: { maxMB: 1, keep: 5 },
  /** 문서 열기, 그리기, 글자 넣기 */
  editor: { maxMB: 5, keep: 3 },
  /** 파일 읽기와 쓰기, 감시 이벤트 버스트 */
  files: { maxMB: 3, keep: 3 },
  /** 작업 폴더 색인하기, 검색, 링크 */
  index: { maxMB: 3, keep: 5 },
  /** SQLite · RecordStore 조회와 저장 */
  storage: { maxMB: 3, keep: 3 },
  /** 신규 확장 기능(noteGraph, library, citations, comments, sectionNotes, export, scaffold, proofing, reader, inlineWriting, embeds 등) */
  features: { maxMB: 5, keep: 3 },
  commands: { maxMB: 3, keep: 3 },
  /** 로그인, 팀 규칙, 요금제를 따진 부탁. 막힌 것은 stopped에 까닭이 남는다 */
  request: { maxMB: 3, keep: 3 },
  /** 화면과 본체 사이의 부탁, 호출률, 페이로드 크기 */
  ipc: { maxMB: 10, keep: 2 },
  /** 에이전트에게 맡긴 일, 모델 부르기, 도구. 시킨 말과 답은 남기지 않는다 */
  agent: { maxMB: 5, keep: 3 },
  /** 뒤에서 도는 일: 기다린 시간, 다시 한 까닭, 쓰는 자리, 멈추지 않는 것 */
  tasks: { maxMB: 5, keep: 3 },
  /** 화면이 멈칫한 때와 누른 뒤 반응 */
  web: { maxMB: 3, keep: 3 },
  /** 그리는 간격, React 화면 갱신, 자리 다시 재기 */
  render: { maxMB: 5, keep: 3 },
  /** 프로세스마다의 CPU와 메모리, 본체가 멈춘 시간 */
  process: { maxMB: 5, keep: 3 },
  /** 기준을 넘은 일. 그때의 묶음과 프로파일은 captures 폴더에 있다 */
  incidents: { maxMB: 3, keep: 5 },
  /** 모든 파트의 실패. 잰 것이면 제 파트에도 남는다 */
  errors: { maxMB: 3, keep: 5 },
  /** 위의 어느 것도 아닌 것. 여기에 쌓이면 파트를 정해 준다 */
  other: { maxMB: 1, keep: 3 },
} as const satisfies Record<string, TelemetryPart>;
export type TelemetryPartName = keyof typeof TELEMETRY_PARTS;

export function partOf(name: string): TelemetryPartName {
  const first = name.split('.', 1)[0]!;
  return Object.hasOwn(TELEMETRY_PARTS, first) ? (first as TelemetryPartName) : 'other';
}

export interface FlowBeginOptions extends MeasureOptions {
  /** 끝을 꼭 알려 주는 일. 오래 걸려도 놓지 않는다 */
  untilEnd?: boolean;
}
/** 시작하는 곳과 끝나는 곳이 다른 일. 이름표(key)로 찾아 잇는다 */
export interface TelemetryFlows {
  /** 같은 이름표의 것이 돌고 있으면 그것은 그만둔 것으로 끝낸다 */
  begin(key: string, name: string, options?: FlowBeginOptions): Measurement;
  get(key: string): Measurement | undefined;
  /** 돌고 있으면 그 안에서, 아니면 따로 잰다 */
  within(key: string): Measures;
  /** 끝났다. 화면에서는 지금까지 바꾼 것이 그려진 뒤에 끝낸다 */
  finish(key: string): void;
  fail(key: string, error: unknown): void;
  /** 끝까지 가지 않았다 */
  cancel(key: string): void;
}
export const APP_FLOW = 'app';
export const WORKSPACE_FLOW = 'workspace';
export const agentFlow = (taskId: string): string => `agent:${taskId}`;
export const documentFlow = (uri: string): string => `document:${uri}`;

/**
 * 걸린 시간, 값, 실패를 남긴다. 꺼져 있으면 하던 일만 그대로 한다.
 * 문서의 글, 파일의 이름과 경로는 넘기지 않는다. 남기는 이름은 `signals.ts`에 등록한다
 */
export const ITelemetryService = createServiceIdentifier<ITelemetryService>('telemetryService');
export interface ITelemetryService extends Measures {
  readonly enabled: boolean;
  readonly log: Logger;
  readonly flows: TelemetryFlows;
  /** 한때의 값 하나 */
  metric(name: string, value: number, unit?: string, attributes?: Readonly<Record<string, unknown>>): void;
  /** 자주 일어나는 일. 2초씩 모아 한 줄로 남긴다 */
  readonly observe: Aggregator['observe'];
  /** 자주 일어나는 일의 횟수. 2초씩 더해 한 줄로 남긴다 */
  readonly count: Aggregator['count'];
  /** React의 `<Profiler onRender>`에 그대로 넘긴다 */
  readonly onReactRender: (id: string, phase: string, actualMs: number, baseMs: number) => void;
  /** pipeline의 단계를 하나씩 잰다. 재지 않으면 없다 */
  readonly aroundStage?: AroundStage;
  /** 모으던 것까지 지금 남긴다 */
  flush(): Promise<void>;
}

/** 통로의 단계 하나를 감싼다. about은 함께 남길 것 */
export type AroundStage = (info: StageLike & { about?: Readonly<Record<string, unknown>> | undefined }, next: () => Promise<{ stopped: string | null }>) => Promise<void>;

/** 끝나지 않는 흐름을 이만큼 뒤에 놓는다. 끝을 알려 줄 화면이 닫혀 있을 때다 */
const GIVE_UP_MS = 60_000;

export interface FlowOptions {
  /** 끝내기 전에 기다릴 것 */
  settled?: () => Promise<void>;
  onFinish?: (key: string) => void;
  aroundStage?: AroundStage;
}

/** 재는 도구에 흐름과 모으기를 얹는다 */
export function toTelemetryService(telemetry: Pick<Telemetry, keyof Measures | 'log' | 'metric' | 'flush'>, aggregator: Aggregator, { settled = async () => undefined, onFinish, aroundStage }: FlowOptions = {}): ITelemetryService {
  const live = new Map<string, { measurement: Measurement; timer: ReturnType<typeof setTimeout> | undefined }>();
  const take = (key: string): Measurement | undefined => {
    const flow = live.get(key);
    if (!flow) return undefined;
    clearTimeout(flow.timer);
    live.delete(key);
    return flow.measurement;
  };
  const flows: TelemetryFlows = {
    begin(key, name, { untilEnd = false, ...options } = {}) {
      flows.cancel(key);
      const measurement = telemetry.start(name, options);
      const timer = untilEnd ? undefined : setTimeout(() => flows.cancel(key), GIVE_UP_MS);
      (timer as { unref?: () => void } | undefined)?.unref?.();
      live.set(key, { measurement, timer });
      return measurement;
    },
    get: (key) => live.get(key)?.measurement,
    within: (key) => flows.get(key) ?? telemetry,
    finish(key) {
      const flow = live.get(key);
      if (!flow) return;
      void settled().then(() => {
        // 기다리는 사이에 끝났거나 새로 시작했다
        if (live.get(key) !== flow) return;
        take(key)?.end();
        onFinish?.(key);
      });
    },
    fail: (key, error) => take(key)?.fail(error),
    cancel: (key) => flows.fail(key, new AppError('cancelled', '취소했습니다')),
  };
  return {
    ...(aroundStage && { aroundStage }),
    enabled: true,
    log: telemetry.log,
    measure: telemetry.measure,
    measureStream: telemetry.measureStream,
    start: telemetry.start,
    flows,
    metric: (name, value, unit, attributes) => telemetry.metric(name, value, unit, attributes),
    observe: aggregator.observe,
    count: aggregator.count,
    onReactRender: (id, phase, actualMs, baseMs) => aggregator.observe('render.commit_ms', actualMs, { by: { id }, about: { phase, base_ms: Number(baseMs.toFixed(2)) } }),
    flush() {
      aggregator.flush();
      return telemetry.flush();
    },
  };
}

const nothing = () => undefined;
const measuresNothing: Measures = {
  measure: <T>(_: string, second: MeasureOptions | ((measurement: Measurement) => T), third?: (measurement: Measurement) => T): T => (typeof second === 'function' ? second : third!)(noMeasurement),
  measureStream: async function* (_, __, source) {
    yield* source(noMeasurement);
  },
  start: () => noMeasurement,
};
const noMeasurement: Measurement = { ...measuresNothing, traceId: '', spanId: '', set: nothing, event: nothing, carrier: () => ({}), end: nothing, fail: nothing };

/** 재지 않을 때. 앱이 켜면서 다른 것을 넘기지 않으면 이것이다 */
export class NoTelemetry implements ITelemetryService {
  readonly enabled = false;
  readonly log: Logger = { debug: nothing, info: nothing, warn: nothing, error: nothing };
  readonly flows: TelemetryFlows = { begin: () => noMeasurement, get: nothing, within: () => measuresNothing, finish: nothing, fail: nothing, cancel: nothing };
  readonly measure = measuresNothing.measure;
  readonly measureStream = measuresNothing.measureStream;
  readonly start = measuresNothing.start;
  readonly metric = nothing;
  readonly observe = nothing;
  readonly count = nothing;
  readonly onReactRender = nothing;
  readonly flush = async () => undefined;
}
registerSingleton(ITelemetryService, NoTelemetry, []);

/** 화면이 남긴 것을 본체로 보낸다. 부탁이 아니라 알림이라서 재지 않는다. 재면 끝없이 돈다 */
export const AppendTelemetry = defineNotice('telemetry.append', { records: z.array(z.unknown()) });
/** 앱을 켠 뒤 쓸 수 있는 화면이 보였다 */
export const AppShown = defineNotice('telemetry.appShown', {});
/** 직전 30초를 파일로 남긴다. 재고 있지 않으면 null */
export const SaveCapture = defineRequest('telemetry.capture', { reason: z.string().default('manual') }, { capture: z.object({ path: z.string(), bytes: z.number() }).nullable() });
/** 본체의 CPU 프로파일을 남긴다. 재고 있지 않으면 null */
export const CaptureCpuProfile = defineRequest('telemetry.cpuProfile', { durationMs: z.number().int().positive().max(30_000).default(5000) }, { capture: z.object({ path: z.string(), bytes: z.number() }).nullable() });

const Level = z.enum(['warn', 'critical']).nullable();
const Diagnostics = z.object({
  /** 쓰는 동안만 잰다. 요즘 쓰지 않았으면 null */
  frames: z.object({ fps: z.number(), fpsLevel: Level, p95Ms: z.number(), p95Level: Level, late: z.number(), missed: z.number() }).nullable(),
  heapMB: z.number().nullable(),
  domNodes: z.number().nullable(),
  mainMemoryMB: z.number(),
  /** memoryMB에는 프로세스들이 함께 쓰는 몫이 겹쳐 든다. 모두 더하려면 privateMB로 */
  processes: z.array(z.object({ type: z.string(), pid: z.number(), cpuPercent: z.number(), memoryMB: z.number(), privateMB: z.number().nullable() })),
  /** 앱만 쓰는 메모리를 모두 더한 것. 알 수 없는 운영체제면 null */
  privateMemoryMB: z.number().nullable(),
  /** 화면의 영역마다 다시 그리는 데 쓴 시간. 많이 쓴 것이 앞 */
  regions: z.array(z.object({ id: z.string(), commits: z.number(), p95Ms: z.number(), maxMs: z.number(), totalMs: z.number() })),
  incidents: z.array(z.object({ at: z.number(), name: z.string(), severity: z.enum(['warn', 'critical']), value: z.number(), unit: z.string() })),
  /** 남기지 못하고 버린 기록 */
  dropped: z.number(),
});
export type Diagnostics = z.infer<typeof Diagnostics>;
/** 진단 창이 보는 요즘의 상태. 재고 있지 않으면 null */
export const GetDiagnostics = defineRequest('telemetry.diagnostics', {}, { diagnostics: Diagnostics.nullable() });
/** 화면의 주소에 붙는 이름. 있으면 재고, 값은 앱 켜기에 잇는 이음표다 */
export const TELEMETRY_PARAM = 'telemetry';

/** 크기를 어림잡는다. 다 세면 그것이 느린 일이 되므로 앞의 몇 개와 얕은 곳만 본다 */
function roughBytes(value: unknown, depth = 0): number {
  if (value === null || value === undefined || depth > 2) return 0;
  if (typeof value === 'string') return value.length * 2;
  if (value instanceof Uint8Array) return value.byteLength;
  if (Array.isArray(value)) {
    const sample = Math.min(value.length, 8);
    let total = 0;
    for (let i = 0; i < sample; i += 1) total += roughBytes(value[i], depth + 1);
    return sample > 0 ? Math.round((total / sample) * value.length) : 0;
  }
  if (typeof value === 'object') {
    let total = 0;
    for (const v of Object.values(value as Record<string, unknown>)) total += roughBytes(v, depth + 1);
    return total;
  }
  return 8;
}

const RATE_WINDOW_MS = 2000;
const LARGE_BYTES = 64 * 1024;

/** 통로의 부탁마다 부른 쪽과 맡은 쪽을 하나의 흐름으로 잰다. 한꺼번에 몰리는지와 큰 답도 본다 */
export function createIpcMeter(telemetry: ITelemetryService): IpcMeter | undefined {
  if (!telemetry.enabled) return undefined;
  const calls = new Map<string, number>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const report = () => {
    timer = undefined;
    const [top] = [...calls].sort((a, b) => b[1] - a[1]);
    const total = [...calls.values()].reduce((sum, count) => sum + count, 0);
    telemetry.metric('ipc.rate', total / (RATE_WINDOW_MS / 1000), 'req/s', { top_channel: top?.[0], top_count: top?.[1], channels: calls.size });
    calls.clear();
  };
  const withCode = async <T>(measurement: Measurement, work: Promise<T>, onResult?: (result: T) => void): Promise<T> => {
    try {
      const result = await work;
      onResult?.(result);
      return result;
    } catch (error) {
      if (error instanceof AppError) measurement.set({ error_code: error.code });
      throw error;
    }
  };
  return {
    call(name, work) {
      calls.set(name, (calls.get(name) ?? 0) + 1);
      if (timer === undefined) {
        timer = setTimeout(report, RATE_WINDOW_MS);
        (timer as { unref?: () => void }).unref?.();
      }
      return telemetry.measure(`ipc.call.${name}`, (measurement) => withCode(measurement, work(measurement.carrier())));
    },
    handle: (name, carrier, work) =>
      telemetry.measure(`ipc.handle.${name}`, { parent: carrier ?? null }, (measurement) =>
        withCode(measurement, work(), (result) => {
          // 답을 만든 쪽에서만 센다. 받는 쪽도 세면 하나가 둘이 된다
          const bytes = roughBytes(result);
          if (bytes >= LARGE_BYTES) telemetry.metric('ipc.payload_kb', Math.round(bytes / 1024), 'KB', { channel: name });
        }),
      ),
  };
}
