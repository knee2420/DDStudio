import './traceView.css';
import type { NameSummary } from '../core/stats';
import { formatMs, messagesFor, type Language } from './messages';

/** `summarize`가 낸 이름별 시간 */
export function SummaryTable({ rows, language = 'ko' }: { rows: readonly NameSummary[]; language?: Language }) {
  const t = messagesFor(language);
  if (rows.length === 0) return <p className="dd-tm-empty">{t('none')}</p>;
  return (
    <table className="dd-tm-table">
      <thead><tr>{(['name', 'count', 'errors', 'median', 'p95', 'max', 'total'] as const).map((key) => <th key={key}>{t(key)}</th>)}</tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.name}><th scope="row">{row.name}</th><td>{row.count}</td><td>{row.errors}</td><td>{formatMs(row.medianMs)}</td><td>{formatMs(row.p95Ms)}</td><td>{formatMs(row.maxMs)}</td><td>{formatMs(row.totalMs)}</td></tr>
        ))}
      </tbody>
    </table>
  );
}
