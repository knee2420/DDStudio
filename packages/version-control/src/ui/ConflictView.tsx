import { Button } from 'design-kit/core/inputs/button';
import { useMemo, useState } from 'react';
import { resolveConflict, type ConflictAnswer } from '../apply/conflicts';
import type { FileOperation, OperationConflict } from '../contract/types';
import { MergeView } from './MergeView';
import { messagesFor, type Language } from './messages';
import './review.css';

export interface ConflictViewProps {
  conflicts: readonly OperationConflict[];
  /** 모두 정했을 때, 고른 대로 할 일. 그대로 두기로 한 것은 빠진다 */
  onResolve: (operations: FileOperation[]) => void;
  onCancel: () => void;
  language?: Language;
}

/** 반영하려는 사이에 바뀐 파일을 어떻게 할지 정하는 화면 */
export function ConflictView({ conflicts, onResolve, onCancel, language = 'ko' }: ConflictViewProps) {
  const t = useMemo(() => messagesFor(language), [language]);
  const [answers, setAnswers] = useState<ReadonlyMap<OperationConflict, ConflictAnswer>>(new Map());
  const answer = (conflict: OperationConflict, value: ConflictAnswer | null) =>
    setAnswers((previous) => {
      const next = new Map(previous);
      if (value === null) next.delete(conflict);
      else next.set(conflict, value);
      return next;
    });
  return (
    <section className="dd-vc-conflicts" data-dd-kit aria-label={t('conflicts')}>
      <p>{t('conflicts.lead')}</p>
      {conflicts.map((conflict) => {
        const chosen = answers.get(conflict);
        const choice = (value: 'keep' | 'overwrite') => (
          <Button size="xs" variant={chosen === value ? 'primary' : 'outline'} aria-pressed={chosen === value} onClick={() => answer(conflict, value)}>{t(`conflict.${value}`)}</Button>
        );
        return (
          <article key={conflict.path}>
            <div className="dd-vc-toolbar">
              {!conflict.merge && <strong className="dd-vc-path">{conflict.path}</strong>}
              <span className="dd-vc-muted">{t(`conflict.${conflict.reason}`)}</span>
              <span className="dd-vc-space" />
              {choice('keep')}
              {choice('overwrite')}
            </div>
            {conflict.merge && <MergeView merge={conflict.merge} language={language} onChange={(text) => answer(conflict, text === null ? null : { text })} />}
          </article>
        );
      })}
      <footer className="dd-vc-toolbar">
        <span className="dd-vc-space" />
        <Button size="sm" variant="ghost" onClick={onCancel}>{t('cancel')}</Button>
        <Button size="sm" variant="primary" disabled={answers.size < conflicts.length} onClick={() => onResolve(conflicts.flatMap((conflict) => resolveConflict(conflict, answers.get(conflict)!)))}>{t('conflict.apply')}</Button>
      </footer>
    </section>
  );
}
