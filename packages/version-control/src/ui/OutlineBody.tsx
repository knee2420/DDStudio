import { Square, SquareCheckBig } from 'lucide-react';
import { useMemo } from 'react';
import type { OutlineRow, ReviewBody } from '../core/types';
import { ChangeCard } from './ChangeCard';
import { Fold, foldRows } from './Fold';
import { InlineText } from './InlineText';
import { useReview } from './reviewContext';

const SHOWN = new Set(['id', 'text', 'children', 'isCompleted', 'isFolded', 'createdAt', 'updatedAt']);

function Row({ row, inline }: { row: OutlineRow; inline: Extract<ReviewBody, { type: 'outline' }>['inline'] }) {
  const { review, t } = useReview();
  const { before, after } = row;
  const node = (after ?? before)!;
  const notes: string[] = [];
  if (before && after && row.change) {
    if (row.movedFrom !== undefined) {
      const reordered = review.body.type === 'outline' && parentText(review.body.rows, row) === row.movedFrom;
      notes.push(reordered ? t('movedWithin') : row.movedFrom ? t('movedFromNode', { name: row.movedFrom }) : t('movedFromRoot'));
    }
    if (!!before.isCompleted !== !!after.isCompleted) notes.push(t(after.isCompleted ? 'outline.completed' : 'outline.uncompleted'));
    for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (!SHOWN.has(name) && JSON.stringify(before[name]) !== JSON.stringify(after[name])) notes.push(t('outline.field', { name }));
    }
  }
  const content = (
    <div className="dd-vc-node" data-done={node.isCompleted || undefined}>
      {node.nodeType === 'checklist' || node.isCompleted ? node.isCompleted ? <SquareCheckBig size={14} aria-label={t('outline.done')} /> : <Square size={14} aria-hidden /> : <span className="dd-vc-bullet" aria-hidden />}
      {before && after ? <InlineText before={before.text} after={after.text} inline={inline} /> : <span className="dd-vc-inline">{!row.change ? node.text : after ? <ins>{node.text}</ins> : <del>{node.text}</del>}</span>}
    </div>
  );
  return (
    <li style={{ paddingInlineStart: `${row.depth * 20}px` }} aria-level={row.depth + 1}>
      {row.change ? <ChangeCard id={row.change} note={notes.join(' · ')}>{content}</ChangeCard> : content}
    </li>
  );
}

/** 바로 위 단계 항목의 글. 맨 위면 '' */
function parentText(rows: readonly OutlineRow[], row: OutlineRow): string {
  for (let i = rows.indexOf(row) - 1; i >= 0; i -= 1) if (rows[i]!.depth < row.depth) return rows[i]!.after?.text ?? rows[i]!.before!.text;
  return '';
}

/** 아웃라인을 트리로 두고 항목마다 표시한다 */
export function OutlineBody({ body }: { body: Extract<ReviewBody, { type: 'outline' }> }) {
  const groups = useMemo(() => foldRows(body.rows), [body.rows]);
  return (
    <ul className="dd-vc-outline">
      {groups.map((group, at) => {
        const show = () => group.rows.map((row) => <Row key={row.id} row={row} inline={body.inline} />);
        return group.fold ? <Fold key={at} count={group.rows.length}>{show}</Fold> : show();
      })}
    </ul>
  );
}
