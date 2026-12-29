import {
  createMetricAggregator,
  type FlightBundle,
  type IncidentInput,
  type Logger,
  type Measurement,
  type MeasureOptions,
  type Measures,
  type Telemetry,
} from 'telemetry';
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
  /** 화면과 본체 사이의 부탁, 호출률, 페이로드 크기 */
  ipc: { maxMB: 10, keep: 2 },
  /** 에이전트에게 맡긴 일, 모델 부르기, 도구. 시킨 말과 답은 남기지 않는다 */
  agent: { maxMB: 5, keep: 3 },
  /** 화면이 멈칫한 때(LoAF)와 누른 뒤 반응(INP) */
  web: { maxMB: 3, keep: 3 },
  /** 렌더러 FPS, 프레임 p95, React 커밋, DOM/앵커/데코레이션 폭주 */
  render: { maxMB: 5, keep: 3 },
  /** Main · Renderer · GPU · Utility 프로세스 CPU, 메모리, GC, 이벤트 루프 지연 */
  process: { maxMB: 5, keep: 3 },
  /** 성능 예산 위반 사건, 블랙박스 덤프·CPU 프로파일 참조 */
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

export interface LiveTelemetrySnapshot {
  enabled: boolean;
  fps: number;
  frameP50Ms: number;
  frameP95Ms: number;
  frameMaxMs: number;
  jankFrames: number;
  droppedFrames: number;
  heapMB: number | null;
  domNodes: number;
  topRegions: readonly { id: string; commits: number; p95Ms: number; maxMs: number; totalMs: number }[];
  recentIncidents: readonly { at: number; name: string; severity: 'warn' | 'critical'; value: number; threshold: number; unit: string }[];
  runningSpans: readonly { name: string; elapsedMs: number }[];
}

const EMPTY_SNAPSHOT: LiveTelemetrySnapshot = {
  enabled: false,
  fps: 0,
  frameP50Ms: 0,
  frameP95Ms: 0,
  frameMaxMs: 0,
  jankFrames: 0,
  droppedFrames: 0,
  heapMB: null,
  domNodes: 0,
  topRegions: [],
  recentIncidents: [],
  runningSpans: [],
};

/**
 * 걸린 시간, 성능 지표, 사건, 실패를 남긴다. 꺼져 있으면 하던 일만 그대로 한다.
 * 문서의 글, 파일의 이름과 경로는 넘기지 않는다
 */
export const ITelemetryService = createServiceIdentifier<ITelemetryService>('telemetryService');
export interface ITelemetryService extends Measures {
  readonly enabled: boolean;
  readonly log: Logger;
  readonly flows: TelemetryFlows;
  metric(name: string, value: number, unit?: string, attributes?: Readonly<Record<string, unknown>>): void;
  /** 고빈도 측정값을 시간 창으로 압축 집계해 남긴다 */
  observe(name: string, value: number, unit?: string, attributes?: Readonly<Record<string, unknown>>): void;
  /** 고빈도 횟수를 시간 창으로 합산해 남긴다 */
  count(name: string, delta?: number, unit?: string, attributes?: Readonly<Record<string, unknown>>): void;
  incident(input: IncidentInput): void;
  /** React <Profiler onRender> 콜백 */
  onReactRender(id: string, phase: 'mount' | 'update' | 'nested-update', actualDuration: number, baseDuration: number): void;
  /** Observable·Decoration·Anchor 등 고빈도 재계산 버스트 계측 */
  recordBurst(name: string, durationMs: number, attributes?: Readonly<Record<string, unknown>>): void;
  /** 인앱 실시간 Perf HUD 스냅샷 */
  liveSnapshot(): LiveTelemetrySnapshot;
  /** 직전 30초 블랙박스 덤프 추출 */
  dumpBundle(reason?: string): FlightBundle | null;
}

/** 끝나지 않는 흐름을 이만큼 뒤에 놓는다. 끝을 알려 줄 화면이 닫혀 있을 때다 */
const GIVE_UP_MS = 60_000;

export interface FlowOptions {
  /** 끝내기 전에 기다릴 것 */
  settled?: () => Promise<void>;
  onFinish?: (key: string) => void;
  onReactRender?: ITelemetryService['onReactRender'];
  recordBurst?: ITelemetryService['recordBurst'];
  liveSnapshot?: () => LiveTelemetrySnapshot;
  dumpBundle?: (reason?: string) => FlightBundle | null;
}

/** 재는 도구 위에 흐름과 창 집계기를 얹는다 */
export function toTelemetryService(
  telemetry: Pick<Telemetry, keyof Measures | 'log' | 'metric' | 'incident'>,
  { settled = async () => undefined, onFinish, onReactRender, recordBurst, liveSnapshot, dumpBundle }: FlowOptions = {},
): ITelemetryService {
  const aggregator = createMetricAggregator(telemetry, { windowMs: 2000 });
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
    enabled: true,
    log: telemetry.log,
    measure: telemetry.measure,
    measureStream: telemetry.measureStream,
    start: telemetry.start,
    flows,
    metric: telemetry.metric,
    observe: aggregator.observe,
    count: aggregator.count,
    incident: telemetry.incident,
    onReactRender: onReactRender ?? nothing,
    recordBurst: recordBurst ?? ((name, durationMs, attributes) => aggregator.observe(name, durationMs, 'ms', attributes)),
    liveSnapshot: liveSnapshot ?? (() => ({ ...EMPTY_SNAPSHOT, enabled: true })),
    dumpBundle: dumpBundle ?? (() => null),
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
  readonly incident = nothing;
  readonly onReactRender = nothing;
  readonly recordBurst = nothing;
  readonly liveSnapshot = () => EMPTY_SNAPSHOT;
  readonly dumpBundle = () => null;
}
registerSingleton(ITelemetryService, NoTelemetry, []);

/** 화면이 남긴 것을 본체로 보낸다. 부탁이 아니라 알림이라서 재지 않는다. 재면 끝없이 돈다 */
export const AppendTelemetry = defineNotice('telemetry.append', { records: z.array(z.unknown()) });
/** 앱을 켠 뒤 쓸 수 있는 화면이 보였다 */
export const AppShown = defineNotice('telemetry.appShown', {});
/** 블랙박스 30초 덤프를 파일로 저장한다 */
export const DumpTelemetry = defineRequest(
  'telemetry.dump',
  { reason: z.string().default('manual'), rendererBundle: z.unknown().nullable().default(null) },
  { path: z.string(), bytes: z.number(), incidents: z.number() },
);
/** 본체 V8 CPU 프로파일(.cpuprofile)을 채집한다 */
export const CaptureCpuProfile = defineRequest(
  'telemetry.cpuProfile',
  { durationMs: z.number().int().positive().max(30_000).default(5000) },
  { path: z.string(), durationMs: z.number(), bytes: z.number() },
);
/** 인앱 Perf HUD용 프로세스별 CPU/메모리 실시간 스냅샷 */
export const GetProcessSnapshot = defineRequest(
  'telemetry.processSnapshot',
  {},
  {
    processes: z.array(z.object({ type: z.string(), pid: z.number(), cpuPercent: z.number(), memoryMB: z.number() })),
    mainHeapMB: z.number(),
    mainRssMB: z.number(),
    recentIncidents: z.number(),
  },
);
/** 화면의 주소에 붙는 이름. 있으면 재고, 값은 앱 켜기에 잇는 이음표다 */
export const TELEMETRY_PARAM = 'telemetry';

let activeTelemetry: ITelemetryService | null = null;
/** 현재 프로세스의 활성 telemetry를 등록한다 (React Context 밖의 핫 패스 계측용) */
export function setActiveTelemetry(telemetry: ITelemetryService | null): void {
  activeTelemetry = telemetry;
}
export function getActiveTelemetry(): ITelemetryService | null {
  return activeTelemetry;
}

/** 대용량 페이로드 추정 (초저부하 얕은 검사: Uint8Array·긴 문자열·큰 배열만 빠르게 산출) */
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

/** 통로의 부탁마다 부른 쪽과 맡은 쪽을 하나의 흐름으로 재고, 2초 창으로 IPC 폭주율과 대용량 페이로드를 감시한다 */
export function createIpcMeter(telemetry: ITelemetryService): IpcMeter | undefined {
  if (!telemetry.enabled) return undefined;
  let windowCalls = 0;
  const channelCounts = new Map<string, number>();
  const RATE_WINDOW_MS = 2000;
  const timer = setInterval(() => {
    if (windowCalls === 0) return;
    const rate = Number((windowCalls / (RATE_WINDOW_MS / 1000)).toFixed(1));
    let topChannel = '';
    let topCount = 0;
    for (const [ch, count] of channelCounts) {
      if (count > topCount) {
        topChannel = ch;
        topCount = count;
      }
    }
    telemetry.metric('ipc.rate', rate, 'req/s', { top_channel: topChannel, top_count: topCount, channels: channelCounts.size });
    windowCalls = 0;
    channelCounts.clear();
  }, RATE_WINDOW_MS);
  (timer as { unref?: () => void }).unref?.();

  const recordChannel = (name: string) => {
    windowCalls += 1;
    channelCounts.set(name, (channelCounts.get(name) ?? 0) + 1);
  };

  const withCode = async <T>(name: string, direction: 'call' | 'handle', measurement: Measurement, work: Promise<T>): Promise<T> => {
    try {
      const result = await work;
      const bytes = roughBytes(result);
      if (bytes >= 64 * 1024) {
        const kb = Number((bytes / 1024).toFixed(1));
        measurement.set({ payload_kb: kb });
        telemetry.metric('ipc.payload_kb', kb, 'KB', { channel: name, direction });
      }
      return result;
    } catch (error) {
      if (error instanceof AppError) measurement.set({ error_code: error.code });
      throw error;
    }
  };
  return {
    call: (name, work) => {
      recordChannel(name);
      return telemetry.measure(`ipc.call.${name}`, (measurement) => withCode(name, 'call', measurement, work(measurement.carrier())));
    },
    handle: (name, carrier, work) => telemetry.measure(`ipc.handle.${name}`, { parent: carrier ?? null }, (measurement) => withCode(name, 'handle', measurement, work())),
  };
}
