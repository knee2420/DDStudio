import { useMemo } from 'react';
import type { CsvBody as Body, CsvCell, CsvRow } from '../../formats/csv/index';
import { DecisionButtons } from '../ChangeCard';
import { Fold, foldRows } from '../Fold';
import { InlineText } from '../InlineText';
import { useReview } from '../reviewContext';

function Text({ cell, inline }: { cell: CsvCell; inline: Body['inline'] }) {
  if (cell.before === undefined || cell.after === undefined || cell.before === cell.after) return cell.after ?? cell.before ?? '';
  return <InlineText before={cell.before} after={cell.after} inline={inline} />;
}

function Row({ row, body }: { row: CsvRow; body: Body }) {
  const { review, state, current, setCurrent } = useReview();
  const change = review.changes.find((candidate) => candidate.id === row.change);
  const kindOf = (cell: CsvCell, column: Body['columns'][number]) => {
    if (change?.kind === 'added' || change?.kind === 'removed') return change.kind;
    if (column.change && (column.before === undefined || column.after === undefined)) return column.after === undefined ? 'removed' : 'added';
    return change && cell.before !== cell.after ? 'modified' : 'same';
  };
  return (
    <tr data-change={row.change ?? undefined} data-kind={change?.kind} data-current={(row.change !== null && current === row.change) || undefined} data-decision={row.change ? state.decisions.get(review.entry.path)?.get(row.change) : undefined} onClick={() => row.change && setCurrent(row.change)}>
      {row.cells.map((cell, i) => <td key={i} data-kind={kindOf(cell, body.columns[i]!)}><Text cell={cell} inline={body.inline} /></td>)}
      <td className="dd-vc-actions">
        {change && <DecisionButtons change={change} />}
        {change?.reason && <div className="dd-vc-reason">{change.reason}</div>}
      </td>
    </tr>
  );
}

/** 표 모양 그대로 두고 바뀐 행과 열을 표시한다 */
export function CsvBody({ body }: { body: Body }) {
  const { review, state, current } = useReview();
  const groups = useMemo(() => foldRows(body.rows), [body.rows]);
  return (
    <div className="dd-vc-scroll">
      <table className="dd-vc-table dd-vc-csv">
        <thead>
          <tr>
            {body.columns.map((column, i) => {
              const change = review.changes.find((candidate) => candidate.id === column.change);
              return (
                <th key={i} scope="col" data-change={column.change ?? undefined} data-kind={change?.kind} data-current={(column.change !== null && current === column.change) || undefined} data-decision={column.change ? state.decisions.get(review.entry.path)?.get(column.change) : undefined}>
                  <Text cell={column} inline={body.inline} />
                  {change && <DecisionButtons change={change} />}
                  {change?.reason && <div className="dd-vc-reason">{change.reason}</div>}
                </th>
              );
            })}
            <th aria-hidden />
          </tr>
        </thead>
        <tbody>
          {groups.map((group, at) => {
            const show = () => group.rows.map((row, i) => <Row key={`${at}-${i}`} row={row} body={body} />);
            return group.fold ? <Fold key={at} count={group.rows.length} columns={body.columns.length + 1}>{show}</Fold> : show();
          })}
        </tbody>
      </table>
    </div>
  );
}
