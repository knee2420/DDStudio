import { Badge } from 'design-kit/core/display/badge';
import type { TelemetryRecord } from '../../src/index';
import { coldOpenMs, commitsOf, growthOf, reportOf, type Action, type ActionReport } from './report';

const ms = (value: number) => (value < 10 ? `${value.toFixed(1)}ms` : `${Math.round(value).toLocaleString()}ms`);
const times = (value: number) => `${value < 10 ? Number(value.toFixed(1)) : Math.round(value)}배`;

const ACTIONS: readonly { action: Action; title: string }[] = [
  { action: 'document.open', title: '문서 열기' },
  { action: 'edit.type', title: '글자 하나 넣기' },
  { action: 'edit.move', title: '커서만 옮기기' },
];

/** 잰 것을 문서 길이별로 보인다. 짙은 칸일수록 그 길이에서 큰 몫이다 */
export function ReportView({ records }: { records: readonly TelemetryRecord[] }) {
  const reports = ACTIONS.map(({ action, title }) => ({ title, report: reportOf(records, action) })).filter(({ report }) => report.columns.length > 0);
  const cold = coldOpenMs(records);
  return (
    <>
      <dl className="tm-figures" data-testid="figures">
        {reports.map(({ title, report }) => {
          const longest = report.columns.at(-1)!;
          return <div key={title}><dt>{title} · {longest.blocks.toLocaleString()}블록</dt><dd>{ms(longest.medianMs)}</dd></div>;
        })}
        {cold !== null && <div><dt>맨 처음 열기 · {reports[0]!.report.columns[0]!.blocks.toLocaleString()}블록</dt><dd>{ms(cold)}</dd></div>}
      </dl>
      {reports.map(({ title, report }) => <ActionTable key={title} title={title} report={report} records={records} />)}
    </>
  );
}

function ActionTable({ title, report, records }: { title: string; report: ActionReport; records: readonly TelemetryRecord[] }) {
  const { columns, rows } = report;
  const totals = columns.map(({ medianMs }) => medianMs);
  const commits = commitsOf(records, report);
  return (
    <section className="tm-report">
      <h3>{title}</h3>
      <table aria-label={title}>
        <thead>
          <tr><th>하는 일</th>{columns.map(({ blocks }) => <th key={blocks}>{blocks.toLocaleString()}블록</th>)}<th>{columns.length > 1 && `${times(columns.at(-1)!.blocks / columns.at(-2)!.blocks)} 길 때`}</th></tr>
        </thead>
        <tbody>
          {rows.map(({ name, label, medians }) => (
            <tr key={name}>
              <th scope="row">{label}<small>{name}</small></th>
              {medians.map((value, i) => <td key={i} style={{ background: `color-mix(in srgb, var(--dd-accent) ${Math.round((value / totals[i]!) * 60)}%, transparent)` }}>{ms(value)}</td>)}
              <GrowthCell columns={columns} values={medians} />
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><th scope="row">모두 (가운데값)</th>{totals.map((value, i) => <td key={i}>{ms(value)}</td>)}<GrowthCell columns={columns} values={totals} /></tr>
          <tr><th scope="row">가장 느린 것</th>{columns.map(({ slowestMs, count }, i) => <td key={i}>{ms(slowestMs)} <small>{count}번 중</small></td>)}<td /></tr>
        </tfoot>
      </table>
      {commits.length > 0 && (
        <p className="tm-commits">
          {columns.at(-1)!.blocks.toLocaleString()}블록에서 한 번에 React가 다시 그린 횟수: {commits.map(({ part, times, ms: spent }) => `${part} ${Number(times.toFixed(1))}번(${ms(spent)})`).join(', ')}
        </p>
      )}
    </section>
  );
}

function GrowthCell({ columns, values }: { columns: ActionReport['columns']; values: readonly number[] }) {
  const growth = growthOf(columns, values);
  if (!growth) return <td>–</td>;
  return <td>{growth.isSteep && <Badge variant="warning">빨리 늘어남</Badge>} {times(growth.time)}</td>;
}
