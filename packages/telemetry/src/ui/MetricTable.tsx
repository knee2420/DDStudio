import './traceView.css';
import type { MetricSummary } from '../core/stats';
import { messagesFor, type Language } from './messages';

const formatValue = (value: number, unit: string): string => {
  const rounded = Math.abs(value) >= 100 ? Math.round(value) : Number(value.toFixed(1));
  return unit ? `${rounded} ${unit}` : String(rounded);
};

/** 메트릭 이름별 분포(중앙값·p95·최대·최근)를 표로 보여 준다 */
export function MetricTable({ rows, language = 'ko' }: { rows: readonly MetricSummary[]; language?: Language }) {
  const t = messagesFor(language);
  if (rows.length === 0) return <p className="dd-tm-empty">{t('noMetrics')}</p>;
  return (
    <table className="dd-tm-table" aria-label={t('metrics')}>
      <thead>
        <tr>
          <th>{t('name')}</th>
          <th>{t('count')}</th>
          <th>{t('median')}</th>
          <th>{t('p95')}</th>
          <th>{t('max')}</th>
          <th>{t('latest')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.name}>
            <th>{row.name}</th>
            <td>{row.count}</td>
            <td>{formatValue(row.median, row.unit)}</td>
            <td>{formatValue(row.p95, row.unit)}</td>
            <td>{formatValue(row.max, row.unit)}</td>
            <td>{formatValue(row.latest, row.unit)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
