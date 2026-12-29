import { useMemo, useState } from 'react';
import { summarize, summarizeMetrics, type TelemetryRecord } from '../../src/index';
import { IncidentView, MetricTable, SummaryTable, TimelineView, TraceView } from '../../src/react';
import { conditionsOf, parseRecords, type Loaded } from './parseRecords';

const ALL = '';

/** 앱이 남긴 파일을 골라 흐름·지표·사건·시간축 상관분석으로 본다 */
export function RecordsViewer() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [condition, setCondition] = useState(ALL);
  const load = async (files: FileList | null) => {
    const texts = await Promise.all([...(files ?? [])].filter((file) => /\.jsonl(\.\d+)?$/.test(file.name)).map((file) => file.text()));
    setLoaded(parseRecords(texts));
    setCondition(ALL);
  };
  const conditions = useMemo(() => conditionsOf(loaded?.records ?? []), [loaded]);
  const shown = useMemo(() => {
    const records: readonly TelemetryRecord[] = loaded?.records ?? [];
    return condition === ALL ? records : records.filter((record) => conditions.get(condition)!.has(record));
  }, [loaded, condition, conditions]);
  const errors = shown.filter((record) => record.kind === 'log' && record.level === 'error').length;
  const incidents = shown.filter((record) => record.kind === 'incident').length;

  return (
    <div className="tm-records">
      <div className="tm-records-bar">
        <label>폴더 <input type="file" aria-label="폴더" ref={(input) => input?.setAttribute('webkitdirectory', '')} onChange={(event) => void load(event.target.files)} /></label>
        <label>파일 <input type="file" aria-label="파일" multiple onChange={(event) => void load(event.target.files)} /></label>
        <label>조건{' '}
          <select aria-label="조건" value={condition} onChange={(event) => setCondition(event.target.value)}>
            <option value={ALL}>모두</option>
            {[...conditions].map(([name, records]) => <option key={name} value={name}>{name} ({records.size})</option>)}
          </select>
        </label>
      </div>
      {loaded && <p role="status">기록 {shown.length}개 · 사건 {incidents}개 · 오류 로그 {errors}개{loaded.broken > 0 && ` · 읽지 못한 줄 ${loaded.broken}개`}</p>}
      {loaded && <IncidentView records={shown} />}
      {loaded && <TimelineView records={shown} />}
      {loaded && <MetricTable rows={summarizeMetrics(shown)} />}
      {loaded && <TraceView key={condition} records={shown} />}
      {loaded && <SummaryTable rows={summarize(shown)} />}
    </div>
  );
}
