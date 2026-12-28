import { TelemetryRecord } from '../../src/index';

export interface Loaded {
  records: TelemetryRecord[];
  /** 쓰다가 꺼져 깨졌거나 모양이 다른 줄 */
  broken: number;
}

const identity = (record: TelemetryRecord): string => (record.kind === 'span' ? record.spanId : JSON.stringify(record));

/** 파일 여럿을 합쳐 일어난 차례로 세운다. 실패는 두 폴더에 있으므로 하나만 남긴다 */
export function parseRecords(texts: readonly string[]): Loaded {
  const found = new Map<string, TelemetryRecord>();
  let broken = 0;
  for (const line of texts.flatMap((text) => text.split('\n'))) {
    if (!line.trim()) continue;
    try {
      const record = TelemetryRecord.parse(JSON.parse(line));
      found.set(identity(record), record);
    } catch {
      broken += 1;
    }
  }
  return { records: [...found.values()].sort((a, b) => a.at - b.at), broken };
}

/** 커밋과 돌린 방식이 같은 것끼리. 개발 서버와 빌드한 앱은 속도가 달라 섞지 않는다 */
export function conditionsOf(records: readonly TelemetryRecord[]): Map<string, Set<TelemetryRecord>> {
  const groups = new Map<string, Set<TelemetryRecord>>();
  for (const record of records) {
    const { commit, build } = record.attributes;
    const name = `${String(commit ?? '커밋 모름')} · ${build === 'built' ? '빌드한 앱' : build === 'dev' ? '개발 서버' : '방식 모름'}`;
    groups.set(name, (groups.get(name) ?? new Set()).add(record));
  }
  return groups;
}
