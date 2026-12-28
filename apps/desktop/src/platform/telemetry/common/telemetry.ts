import type { Logger, Measurement, MeasureOptions, Measures, Telemetry } from 'telemetry';
import { z } from 'zod';
import { registerSingleton } from '../../instantiation/common/extensions';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import { AppError } from '../../ipc/common/appError';
import { defineNotice, type IpcMeter } from '../../ipc/common/ipc';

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
  /** 파일 읽기와 쓰기 */
  files: { maxMB: 3, keep: 3 },
  /** 작업 폴더 색인하기 */
  index: { maxMB: 1, keep: 5 },
  commands: { maxMB: 3, keep: 3 },
  /** 화면과 본체 사이의 부탁 */
  ipc: { maxMB: 10, keep: 2 },
  /** 에이전트에게 맡긴 일, 모델 부르기, 도구. 시킨 말과 답은 남기지 않는다 */
  agent: { maxMB: 5, keep: 3 },
  /** 화면이 멈칫한 때와 누른 뒤 반응까지 */
  web: { maxMB: 3, keep: 3 },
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
 * 걸린 시간과 실패를 남긴다. 꺼져 있으면 하던 일만 그대로 한다.
 * 문서의 글, 파일의 이름과 경로는 넘기지 않는다
 */
export const ITelemetryService = createServiceIdentifier<ITelemetryService>('telemetryService');
export interface ITelemetryService extends Measures {
  readonly enabled: boolean;
  readonly log: Logger;
  readonly flows: TelemetryFlows;
}

/** 끝나지 않는 흐름을 이만큼 뒤에 놓는다. 끝을 알려 줄 화면이 닫혀 있을 때다 */
const GIVE_UP_MS = 60_000;

export interface FlowOptions {
  /** 끝내기 전에 기다릴 것 */
  settled?: () => Promise<void>;
  onFinish?: (key: string) => void;
}

/** 재는 도구 위에 흐름을 얹는다 */
export function toTelemetryService(telemetry: Pick<Telemetry, keyof Measures | 'log'>, { settled = async () => undefined, onFinish }: FlowOptions = {}): ITelemetryService {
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
  return { enabled: true, log: telemetry.log, measure: telemetry.measure, measureStream: telemetry.measureStream, start: telemetry.start, flows };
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
}
registerSingleton(ITelemetryService, NoTelemetry, []);

/** 화면이 남긴 것을 본체로 보낸다. 부탁이 아니라 알림이라서 재지 않는다. 재면 끝없이 돈다 */
export const AppendTelemetry = defineNotice('telemetry.append', { records: z.array(z.unknown()) });
/** 앱을 켠 뒤 쓸 수 있는 화면이 보였다 */
export const AppShown = defineNotice('telemetry.appShown', {});
/** 화면의 주소에 붙는 이름. 있으면 재고, 값은 앱 켜기에 잇는 이음표다 */
export const TELEMETRY_PARAM = 'telemetry';

/** 통로의 부탁마다 부른 쪽과 맡은 쪽을 하나의 흐름으로 잰다 */
export function createIpcMeter(telemetry: ITelemetryService): IpcMeter | undefined {
  if (!telemetry.enabled) return undefined;
  const withCode = async <T>(measurement: Measurement, work: Promise<T>): Promise<T> => {
    try {
      return await work;
    } catch (error) {
      if (error instanceof AppError) measurement.set({ error_code: error.code });
      throw error;
    }
  };
  return {
    call: (name, work) => telemetry.measure(`ipc.call.${name}`, (measurement) => withCode(measurement, work(measurement.carrier()))),
    handle: (name, carrier, work) => telemetry.measure(`ipc.handle.${name}`, { parent: carrier ?? null }, (measurement) => withCode(measurement, work())),
  };
}
