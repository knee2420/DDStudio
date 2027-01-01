import { join } from 'node:path';
import { createAggregator, createBudgetWatcher, createFlightRecorder, createRouterSink, createTelemetry, measureStages, redact, type Attributes, type Processor, type TelemetryRecord } from 'telemetry';
import { asyncContext, createCaptureStore, createOutsideWatcher, createFileSink, createIncidentCapture, sampleProcess, type Capture, type Reading } from 'telemetry/node';
import type { IResourceProbe } from '../common/resources';
import { APP_SIGNALS } from '../common/signals';
import { partOf, TELEMETRY_PARTS, toTelemetryService, type AroundStage, type Diagnostics, type ITelemetryService, type TelemetryPartName } from '../common/telemetry';
import { diagnose } from './diagnose';

export interface TelemetryHostOptions {
  /** 이 안에 파트마다 폴더가 생긴다 */
  folder: string;
  /** 모든 줄에 적는 조건. 커밋, 켠 번호, 개발 서버인지 */
  attributes: Attributes;
  /** 앱의 프로세스마다 CPU와 메모리. Electron의 `app.getAppMetrics()` */
  readProcesses?: () => Diagnostics['processes'];
  /** 에이전트가 보는 숨은 창의 수 */
  countPages?: () => number;
}

export interface TelemetryHost {
  readonly service: ITelemetryService;
  /** 화면이 보낸 것을 받아 함께 남긴다 */
  receive(records: unknown): void;
  /** 직전 30초를 captures 폴더에 남긴다 */
  capture(reason: string): Promise<Capture>;
  captureCpu(durationMs?: number): Promise<Capture>;
  diagnostics(): Diagnostics;
  readonly resources: IResourceProbe;
  /** 남은 것을 쓰고 닫는다 */
  dispose(): Promise<void>;
}

const hasFailed = (record: TelemetryRecord): boolean => (record.kind === 'span' ? record.status === 'error' : record.kind === 'log' && record.level === 'error');

/** 기록 하나가 갈 파트. 실패는 제 파트와 errors에 모두 둔다 */
function routesOf(record: TelemetryRecord): TelemetryPartName[] {
  if (record.kind === 'incident' || record.kind === 'profile') return ['incidents'];
  if (hasFailed(record)) {
    if (record.kind === 'log') return ['errors'];
    const own = partOf(record.name);
    return own === 'errors' ? ['errors'] : [own, 'errors'];
  }
  return [partOf(record.name)];
}

/** 우리가 만든 실패의 글에는 문서의 이름이 들어 있다. 종류는 error_code에 있고, 온 글은 logs/main.log에 있다 */
const hideNames: Processor = (record) => {
  if ((record.kind !== 'span' && record.kind !== 'log') || record.error?.type !== 'AppError') return record;
  const stack = record.error.stack?.split('\n').filter((line) => /^\s+at /.test(line)).join('\n') ?? null;
  return { ...record, error: { type: 'AppError', message: '', stack } };
};

/**
 * 본체 쪽. 화면과 본체의 기록이 모두 여기로 모인다.
 *
 *   들어온 기록 → 가리기·조건 적기(한 번) → 파일(파트마다)
 *                                        → 최근 30초(메모리)
 *                                        → 기준 견주기 → 사건 → 심각하면 앞뒤를 captures에
 */
/** 하나라도 모르면 더하지 않는다. 모자란 합계는 줄어든 것처럼 보인다 */
function privateTotal(processes: Diagnostics['processes']): number | null {
  if (processes.length === 0 || processes.some(({ privateMB }) => privateMB === null)) return null;
  return Math.round(processes.reduce((sum, { privateMB }) => sum + privateMB!, 0));
}

export function createTelemetryHost({ folder, attributes, readProcesses, countPages }: TelemetryHostOptions): TelemetryHost {
  const stamp: Processor = (record) => ({ ...record, attributes: { ...record.attributes, ...attributes } });
  const recorder = createFlightRecorder();
  const files = createRouterSink<TelemetryPartName>({
    id: 'files',
    route: routesOf,
    create: (part) => {
      const { maxMB, keep } = TELEMETRY_PARTS[part];
      return createFileSink({ id: part, file: join(folder, part, 'records.jsonl'), maxBytes: maxMB * 1024 * 1024, keep });
    },
  });
  const telemetry = createTelemetry({ service: 'main', context: asyncContext(), process: [hideNames, redact(), stamp], sinks: [files, recorder.sink] });

  const captures = createCaptureStore({ folder: join(folder, 'captures'), telemetry });
  const incidentCapture = createIncidentCapture({ recorder, captures, onError: (error) => telemetry.log.warn('묶음을 쓰지 못했습니다', { reason: String(error) }) });
  telemetry.addSink(
    createBudgetWatcher(telemetry, {
      signals: APP_SIGNALS,
      explain: ({ at, durationMs = 0, ...record }) =>
        recorder
          .during(at, at + durationMs)
          .filter(({ span }) => !('spanId' in record) || span.spanId !== record.spanId)
          .slice(0, 5)
          .map(({ span, overlapMs }) => ({ name: span.name, value: Math.round(overlapMs), unit: 'ms' })),
      onIncident: incidentCapture.onIncident,
    }),
  );

  // 본체는 스스로 재는 값(process.*)이 더 자세하므로 뺀다. 혼자 쓰는 메모리만은 밖에서 재야 안다
  const others = (): readonly Reading[] => {
    const processes = readProcesses?.() ?? [];
    const total = privateTotal(processes);
    const readings = processes.flatMap(({ type, pid, cpuPercent, memoryMB, privateMB }): Reading[] => {
      const from = { attributes: { process_type: type, pid } };
      const own = privateMB === null ? [] : [{ name: 'process.private', value: Number(privateMB.toFixed(1)), unit: 'MB', ...from }];
      return type === 'Browser' ? own : [{ name: 'process.cpu', value: Number(cpuPercent.toFixed(2)), unit: '%', ...from }, { name: 'process.memory', value: Number(memoryMB.toFixed(1)), unit: 'MB', ...from }, ...own];
    });
    return total === null ? readings : [...readings, { name: 'process.private_total', value: total, unit: 'MB', attributes: { processes: processes.length } }];
  };
  const readOutside = createOutsideWatcher({ known: () => new Set(readProcesses?.().map(({ pid }) => pid)) });
  const stopSampling = sampleProcess(telemetry, { attributes: { process_type: 'Browser', pid: process.pid }, more: others });
  const service = toTelemetryService(telemetry, createAggregator(telemetry), { aroundStage: measureStages<Parameters<AroundStage>[0]>(telemetry, { attributes: ({ about }) => about }).around });

  return {
    service,
    // 우리 화면이 만든 것이라 모양만 빠르게 본다
    receive: (records) => void telemetry.receive(records, { trusted: true }),
    capture: (reason) => captures.saveBundle(recorder.snapshot(reason)),
    resources: {
      async read() {
        // 바깥을 읽는 데 1초쯤 걸린다. 우리 것은 부른 때의 모습이어야 하므로 먼저 본다
        const processes = readProcesses?.() ?? [];
        const own = { privateMB: privateTotal(processes), processes: processes.length, hiddenPages: countPages?.() ?? 0 };
        const outside = await readOutside().catch((error: unknown) => {
          telemetry.log.warn('바깥 프로그램을 읽지 못했습니다', { reason: String(error) });
          return [];
        });
        return { ...own, outside };
      },
    },
    captureCpu: (durationMs) => captures.captureCpu(durationMs),
    diagnostics: () => {
      const processes = readProcesses?.() ?? [];
      return {
        ...diagnose(recorder.recent()),
        mainMemoryMB: Math.round(process.memoryUsage().rss / 1024 / 1024),
        processes,
        privateMemoryMB: privateTotal(processes),
        dropped: telemetry.status().reduce((sum, { dropped }) => sum + dropped, 0),
      };
    },
    async dispose() {
      stopSampling();
      await service.flush();
      await incidentCapture.dispose();
      await telemetry.dispose();
    },
  };
}
