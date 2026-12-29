import { join } from 'node:path';
import {
  createBudgetWatcher,
  createFlightRecorder,
  createRouterSink,
  createTelemetry,
  redact,
  type Attributes,
  type FlightBundle,
  type Processor,
  type TelemetryRecord,
} from 'telemetry';
import { asyncContext, captureCpuProfile, createFileSink, sampleProcess, writeFlightBundle, type CapturedArtifact, type Reading } from 'telemetry/node';
import { partOf, TELEMETRY_PARTS, toTelemetryService, type ITelemetryService, type TelemetryPartName } from '../common/telemetry';

export interface ProcessMetricEntry {
  type: string;
  pid: number;
  cpuPercent: number;
  memoryMB: number;
}

export interface TelemetryHostOptions {
  /** 이 안에 파트마다 폴더가 생긴다 */
  folder: string;
  /** 모든 줄에 적는 조건. 커밋, 켠 번호, 개발 서버인지 */
  attributes: Attributes;
  /** Electron app.getAppMetrics() 등 모든 프로세스(Main·Renderer·GPU·Utility) 상태 읽기 */
  readProcesses?: () => readonly ProcessMetricEntry[];
  /** 프로세스 샘플링 주기(ms). 기본 5000ms */
  processSampleMs?: number;
}

export interface TelemetryHost {
  readonly service: ITelemetryService;
  /** 화면이 보낸 것을 받아 함께 남긴다 */
  receive(records: unknown): void;
  /** 직전 30초 블랙박스 덤프를 incidents 폴더에 저장한다 */
  dump(reason?: string, rendererBundle?: unknown): Promise<{ path: string; bytes: number; incidents: number }>;
  /** 본체 V8 CPU 프로파일(.cpuprofile)을 채집한다 */
  captureProfile(durationMs?: number): Promise<CapturedArtifact>;
  /** 실시간 프로세스별 CPU/메모리 스냅샷 */
  processSnapshot(): { processes: ProcessMetricEntry[]; mainHeapMB: number; mainRssMB: number; recentIncidents: number };
  /** 남은 것을 쓰고 닫는다 */
  dispose(): Promise<void>;
}

const hasFailed = (record: TelemetryRecord): boolean => (record.kind === 'span' ? record.status === 'error' : record.kind === 'log' && record.level === 'error');

/** 레코드 1건이 저장될 파트 목록을 O(1)로 결정한다 */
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

const MB = 1024 * 1024;

/** 본체 쪽. 단일 RouterSink + FlightRecorder + BudgetWatcher + ProcessSampler로 저부하 통합 수집한다 */
export function createTelemetryHost({ folder, attributes, readProcesses, processSampleMs = 5000 }: TelemetryHostOptions): TelemetryHost {
  const stamp: Processor = (record) => ({ ...record, attributes: { ...record.attributes, ...attributes } });
  const recorder = createFlightRecorder({ windowMs: 30_000, maxRecords: 4_000 });
  const router = createRouterSink<TelemetryPartName>({
    id: 'parts-router',
    flushMs: 1000,
    batchSize: 500,
    route: routesOf,
    process: [hideNames, redact(), stamp],
    create: (part) => {
      const { maxMB, keep } = TELEMETRY_PARTS[part];
      return createFileSink({ id: part, file: join(folder, part, 'records.jsonl'), maxBytes: maxMB * MB, keep });
    },
  });

  const telemetry = createTelemetry({
    service: 'main',
    context: asyncContext(),
    sinks: [router, recorder.sink],
  });

  const incidentsFolder = join(folder, 'incidents');
  let lastAutoDumpAt = 0;
  const budgetSink = createBudgetWatcher(telemetry, {
    cooldownMs: 5_000,
    onIncident: (inc) => {
      if (inc.severity !== 'critical') return;
      const now = Date.now();
      // 심각 사건(critical)은 최소 30초 간격으로 블랙박스 덤프를 자동 보존한다
      if (now - lastAutoDumpAt < 30_000) return;
      lastAutoDumpAt = now;
      void writeFlightBundle(incidentsFolder, recorder.snapshot(`auto-${inc.category}`), telemetry).catch(() => undefined);
    },
  });
  telemetry.addSink(budgetSink);

  const more = readProcesses
    ? (): readonly Reading[] =>
        readProcesses().flatMap(({ type, pid, cpuPercent, memoryMB }) => [
          { name: 'process.cpu', value: Number(cpuPercent.toFixed(2)), unit: '%', attributes: { process_type: type, pid } },
          { name: 'process.memory', value: Number(memoryMB.toFixed(1)), unit: 'MB', attributes: { process_type: type, pid } },
        ])
    : undefined;
  const stopProcessSampler = sampleProcess(telemetry, { everyMs: processSampleMs, more });

  const service = toTelemetryService(telemetry, {
    dumpBundle: (reason) => recorder.snapshot(reason),
  });

  return {
    service,
    // 내부 렌더러 IPC는 trusted fast-path로 메인 이벤트 루프의 동기 Zod 파싱 부하를 피한다
    receive: (records) => void telemetry.receive(records, { trusted: true }),
    async dump(reason = 'manual', rendererBundle = null) {
      const mainBundle = recorder.snapshot(reason);
      const merged: FlightBundle =
        rendererBundle && typeof rendererBundle === 'object' && Array.isArray((rendererBundle as FlightBundle).records)
          ? {
              ...mainBundle,
              records: [...mainBundle.records, ...(rendererBundle as FlightBundle).records].sort((a, b) => a.at - b.at),
              recordCount: mainBundle.recordCount + (rendererBundle as FlightBundle).records.length,
              incidents: [...mainBundle.incidents, ...((rendererBundle as FlightBundle).incidents ?? [])],
            }
          : mainBundle;
      const saved = await writeFlightBundle(incidentsFolder, merged, telemetry);
      return { path: saved.path, bytes: saved.bytes, incidents: merged.incidents.length };
    },
    captureProfile: (durationMs = 5000) => captureCpuProfile({ durationMs, folder: incidentsFolder, telemetry }),
    processSnapshot() {
      const { rss, heapUsed } = process.memoryUsage();
      return {
        processes: readProcesses ? [...readProcesses()] : [],
        mainHeapMB: Number((heapUsed / MB).toFixed(1)),
        mainRssMB: Number((rss / MB).toFixed(1)),
        recentIncidents: recorder.recentIncidents(20).length,
      };
    },
    async dispose() {
      stopProcessSampler();
      await telemetry.dispose();
    },
  };
}
