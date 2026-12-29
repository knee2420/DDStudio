import './traceView.css';
import { Badge } from 'design-kit/core/display/badge';
import { useMemo } from 'react';
import type { IncidentRecord, TelemetryRecord } from '../contract/records';
import { buildTimeline } from '../core/stats';
import { formatMs, messagesFor, type Language } from './messages';

/** 성능 예산 초과·멈칫 사건 목록과 주범 후보를 보여 준다 */
export function IncidentView({ records, language = 'ko' }: { records: readonly TelemetryRecord[]; language?: Language }) {
  const t = messagesFor(language);
  const incidents = useMemo(
    () => records.filter((r): r is IncidentRecord => r.kind === 'incident').sort((a, b) => b.at - a.at),
    [records],
  );
  if (incidents.length === 0) return <p className="dd-tm-empty">{t('noIncidents')}</p>;
  return (
    <section className="dd-tm-incidents" aria-label={t('incidents')}>
      {incidents.slice(0, 50).map((item, idx) => (
        <article key={`${item.at}-${item.name}-${idx}`} className="dd-tm-incident" data-severity={item.severity}>
          <header>
            <Badge variant={item.severity === 'critical' ? 'danger' : 'warning'}>{item.severity}</Badge>
            <strong>{item.name}</strong>
            <small>{new Date(item.at).toLocaleTimeString()}</small>
          </header>
          <p>
            {item.value} {item.unit} ({t('threshold')}: {item.threshold} {item.unit}) · {item.service}
          </p>
          {item.topContributors.length > 0 && (
            <small>
              {t('contributors')}: {item.topContributors.map((c) => `${c.name}(${c.value}${c.unit})`).join(', ')}
            </small>
          )}
        </article>
      ))}
    </section>
  );
}

/** 스팬·Long Frame·FPS·이벤트 루프 지연·IPC·메모리를 같은 시간 눈금으로 비교한다 */
export function TimelineView({ records, bucketMs = 2000, language = 'ko' }: { records: readonly TelemetryRecord[]; bucketMs?: number; language?: Language }) {
  const t = messagesFor(language);
  const buckets = useMemo(() => buildTimeline(records, bucketMs).slice(-60).reverse(), [records, bucketMs]);
  if (buckets.length === 0) return <p className="dd-tm-empty">{t('none')}</p>;
  return (
    <table className="dd-tm-table" aria-label={t('timeline')}>
      <thead>
        <tr>
          <th>{t('started')}</th>
          <th>FPS</th>
          <th>Frame p95</th>
          <th>LoAF</th>
          <th>Loop Lag</th>
          <th>IPC</th>
          <th>Heap</th>
          <th>Top Span</th>
        </tr>
      </thead>
      <tbody>
        {buckets.map((b) => (
          <tr key={b.at} data-hot={b.incidents > 0 || b.maxLongTaskMs >= 100 || (b.fps !== null && b.fps < 45) ? 'true' : undefined}>
            <th>{new Date(b.at).toLocaleTimeString()}</th>
            <td>{b.fps !== null ? `${b.fps}` : '—'}</td>
            <td>{b.frameP95Ms !== null ? formatMs(b.frameP95Ms) : '—'}</td>
            <td>{b.longTasks > 0 ? `${b.longTasks} (${formatMs(b.maxLongTaskMs)})` : '—'}</td>
            <td>{b.loopLagMs !== null ? formatMs(b.loopLagMs) : '—'}</td>
            <td>{b.ipcCount > 0 ? b.ipcCount : '—'}</td>
            <td>{b.heapMB !== null ? `${Math.round(b.heapMB)} MB` : '—'}</td>
            <td>{b.topSpan ? `${b.topSpan} (${formatMs(b.maxSpanMs)})` : '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
