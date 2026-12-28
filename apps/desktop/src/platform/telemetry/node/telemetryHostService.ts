import { join } from 'node:path';
import { createTelemetry, redact, type Attributes, type Processor, type TelemetryRecord } from 'telemetry';
import { asyncContext, createFileSink } from 'telemetry/node';
import { partOf, TELEMETRY_PARTS, toTelemetryService, type ITelemetryService, type TelemetryPartName } from '../common/telemetry';

export interface TelemetryHostOptions {
  /** 이 안에 파트마다 폴더가 생긴다 */
  folder: string;
  /** 모든 줄에 적는 조건. 커밋, 켠 번호, 개발 서버인지 */
  attributes: Attributes;
}

export interface TelemetryHost {
  readonly service: ITelemetryService;
  /** 화면이 보낸 것을 받아 함께 남긴다 */
  receive(records: unknown): void;
  /** 남은 것을 쓰고 닫는다 */
  dispose(): Promise<void>;
}

const hasFailed = (record: TelemetryRecord): boolean => (record.kind === 'span' ? record.status === 'error' : record.kind === 'log' && record.level === 'error');

/** 실패는 errors에도 남는다. 잰 것은 제 파트에도 두어야 흐름에 빈칸이 없다 */
function belongsTo(record: TelemetryRecord, part: TelemetryPartName): boolean {
  if (hasFailed(record) && part === 'errors') return true;
  if (hasFailed(record) && record.kind === 'log') return false;
  return partOf(record.name) === part;
}

/** 우리가 만든 실패의 글에는 문서의 이름이 들어 있다. 종류는 error_code에 있고, 온 글은 logs/main.log에 있다 */
const hideNames: Processor = (record) => {
  if ((record.kind !== 'span' && record.kind !== 'log') || record.error?.type !== 'AppError') return record;
  const stack = record.error.stack?.split('\n').filter((line) => /^\s+at /.test(line)).join('\n') ?? null;
  return { ...record, error: { type: 'AppError', message: '', stack } };
};

/** 본체 쪽. 본체와 화면이 잰 것을 모아 파트별 파일에 남긴다 */
export function createTelemetryHost({ folder, attributes }: TelemetryHostOptions): TelemetryHost {
  const stamp: Processor = (record) => ({ ...record, attributes: { ...record.attributes, ...attributes } });
  const parts = Object.entries(TELEMETRY_PARTS) as [TelemetryPartName, (typeof TELEMETRY_PARTS)[TelemetryPartName]][];
  const telemetry = createTelemetry({
    service: 'main',
    context: asyncContext(),
    sinks: parts.map(([part, { maxMB, keep }]) =>
      createFileSink({ id: part, file: join(folder, part, 'records.jsonl'), maxBytes: maxMB * 1024 * 1024, keep, process: [(record) => (belongsTo(record, part) ? record : null), hideNames, redact(), stamp] }),
    ),
  });
  return { service: toTelemetryService(telemetry), receive: (records) => void telemetry.receive(records), dispose: () => telemetry.dispose() };
}
