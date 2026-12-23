import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Check, Undo2 } from 'lucide-react';
import type { ReactNode } from 'react';
import type { FileChangeKind, ReviewChange } from '../contract/types';
import { useReview } from './reviewContext';

export const KIND_COLOR: Record<ReviewChange['kind'] | FileChangeKind, 'success' | 'danger' | 'warning' | 'info' | 'neutral'> = {
  added: 'success',
  removed: 'danger',
  deleted: 'danger',
  modified: 'warning',
  moved: 'info',
  renamed: 'info',
  split: 'warning',
  merged: 'warning',
  format: 'neutral',
};

/** 변경 하나를 받거나 되돌리는 단추. 다시 누르면 정하지 않은 상태로 돌아간다 */
export function DecisionButtons({ change }: { change: ReviewChange }) {
  const { session, state, review, readOnly, setCurrent, t } = useReview();
  if (readOnly) return null;
  const { path } = review.entry;
  const decision = state.decisions.get(path)?.get(change.id);
  const button = (value: 'accepted' | 'rejected') => (
    <Button
      size="xs"
      variant={decision === value ? (value === 'accepted' ? 'primary' : 'danger') : 'outline'}
      aria-pressed={decision === value}
      onClick={() => {
        setCurrent(change.id);
        session.decide(path, [change.id], decision === value ? null : value);
      }}
    >
      {value === 'accepted' ? <Check size={12} aria-hidden /> : <Undo2 size={12} aria-hidden />}
      {t(value === 'accepted' ? 'accept' : 'reject')}
    </Button>
  );
  return (
    <span className="dd-vc-decide">
      {button('accepted')}
      {button('rejected')}
    </span>
  );
}

/** 변경 하나의 종류, 이유, 단추와 그 내용 */
export function ChangeCard({ id, note, children, anchor = true }: { id: string; note?: string; children?: ReactNode; /** 한 변경이 두 곳에 보이면 한쪽만 이동 대상이 된다 */ anchor?: boolean }) {
  const { review, state, current, setCurrent, t } = useReview();
  const change = review.changes.find((candidate) => candidate.id === id)!;
  return (
    <section
      className="dd-vc-change"
      data-change={anchor ? id : undefined}
      data-kind={change.kind}
      data-decision={state.decisions.get(review.entry.path)?.get(id)}
      data-current={current === id || undefined}
      aria-label={`${t(`kind.${change.kind}`)}: ${change.label}`}
      onClick={() => setCurrent(id)}
    >
      <header className="dd-vc-change-bar">
        <Badge variant={KIND_COLOR[change.kind]}>{t(`kind.${change.kind}`)}</Badge>
        {note && <span className="dd-vc-muted">{note}</span>}
        {change.reason && <span className="dd-vc-reason">{change.reason}</span>}
        <DecisionButtons change={change} />
      </header>
      {children}
    </section>
  );
}
