import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Check, MessageSquareText, Undo2, X } from 'lucide-react';
import type { FileChangeKind, ReviewChange } from '../contract/types';
import type { Translate } from './messages';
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

/** 변경 하나를 받거나 되돌리는 단추. 고르는 중이면 다시 누르면 정하지 않은 상태로 돌아간다 */
function DecisionButtons({ change, isSmall = false }: { change: ReviewChange; /** 그림만 있는 단추 */ isSmall?: boolean }) {
  const { session, state, review, readOnly, revert, setCurrent, t } = useReview();
  if (readOnly) return null;
  if (revert) {
    return (
      <span className="dd-vc-decide">
        <Button size="xs" variant="outline" {...(isSmall && { 'aria-label': t('revert'), title: t('revert') })} onClick={() => revert([change.id])}><Undo2 size={12} aria-hidden />{!isSmall && t('revert')}</Button>
      </span>
    );
  }
  const { path } = review.entry;
  const decision = state.decisions.get(path)?.get(change.id);
  const button = (value: 'accepted' | 'rejected') => {
    const name = t(value === 'accepted' ? 'accept' : 'reject');
    return (
    <Button
      size="xs"
      variant={decision === value ? (value === 'accepted' ? 'primary' : 'danger') : 'outline'}
      aria-pressed={decision === value}
      {...(isSmall && { 'aria-label': name, title: name })}
      onClick={() => {
        setCurrent(change.id);
        session.decide(path, [change.id], decision === value ? null : value);
      }}
    >
      {value === 'accepted' ? <Check size={12} aria-hidden /> : <X size={12} aria-hidden />}
      {!isSmall && name}
    </Button>
    );
  };
  return (
    <span className="dd-vc-decide">
      {button('accepted')}
      {button('rejected')}
    </span>
  );
}

const nameOf = (change: ReviewChange, t: Translate) => `${t(`kind.${change.kind}`)}: ${change.label}`;
const find = (changes: readonly ReviewChange[], id: string) => changes.find((candidate) => candidate.id === id);

/** 끼운 화면에서 변경 옆에 놓이는 작은 단추 */
export function ChangeActions({ id }: { id: string }) {
  const { review, setCurrent, t } = useReview();
  const change = find(review.changes, id);
  if (!change) return null;
  return (
    <span className="dd-vc-actions" role="group" aria-label={nameOf(change, t)}>
      {change.reason && (
        <Pressable className="dd-vc-why" title={change.reason} aria-label={`${t('reason')}: ${change.reason}`} onClick={() => setCurrent(id)}><MessageSquareText size={14} aria-hidden /></Pressable>
      )}
      <DecisionButtons change={change} isSmall />
    </span>
  );
}

/** 화면 안에 자리가 없는 변경과 원문의 줄에 붙은 변경. 종류, 이유, 단추를 한 줄로 보인다 */
export function ChangeCard({ id, note }: { id: string; note?: string }) {
  const { review, state, current, readOnly, t } = useReview();
  const change = find(review.changes, id);
  if (!change) return null;
  const look = { 'data-change': id, 'data-kind': change.kind, 'data-current': current === id || undefined };
  // 보기만 할 때는 원문의 줄 사이를 벌리지 않고 찾아갈 자리만 남긴다
  if (readOnly && !note && !change.reason) return <i className="dd-vc-place" {...look} />;
  return (
    <section className="dd-vc-change" {...look} data-decision={state.decisions.get(review.entry.path)?.get(id)} aria-label={nameOf(change, t)}>
      <Badge variant={KIND_COLOR[change.kind]}>{t(`kind.${change.kind}`)}</Badge>
      {note && <span className="dd-vc-muted">{note}</span>}
      {change.reason && <span className="dd-vc-reason">{change.reason}</span>}
      <DecisionButtons change={change} />
    </section>
  );
}
