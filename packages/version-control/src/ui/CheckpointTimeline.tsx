import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useMemo } from 'react';
import type { Checkpoint } from '../contract/types';
import { messagesFor, type Language } from './messages';
import './review.css';

export interface CheckpointTimelineProps {
  /** 오래된 순서. 화면에는 최근 것부터 보인다 */
  checkpoints: readonly Checkpoint[];
  /** 지금 비교하고 있는 시점 */
  selected?: string;
  onCompare: (id: string) => void;
  onRestore?: (id: string) => void;
  language?: Language;
}

export function CheckpointTimeline({ checkpoints, selected, onCompare, onRestore, language = 'ko' }: CheckpointTimelineProps) {
  const t = useMemo(() => messagesFor(language), [language]);
  if (checkpoints.length === 0) return <p className="dd-vc-empty">{t('timeline.empty')}</p>;
  return (
    <ol className="dd-vc-timeline" data-dd-kit aria-label={t('timeline')}>
      {checkpoints.toReversed().map((checkpoint) => (
        <li key={checkpoint.id} data-selected={checkpoint.id === selected || undefined}>
          <div className="dd-vc-toolbar">
            <strong>{checkpoint.label}</strong>
            <Badge variant={checkpoint.authorType === 'agent' ? 'accent' : 'neutral'}>{checkpoint.authorId ?? t(`timeline.${checkpoint.authorType}`)}</Badge>
          </div>
          <span className="dd-vc-muted">
            <time dateTime={new Date(checkpoint.createdAt).toISOString()}>{new Date(checkpoint.createdAt).toLocaleString(language)}</time> · {t('timeline.files', { count: Object.keys(checkpoint.files).length })} · {checkpoint.id}
          </span>
          <div className="dd-vc-decide">
            <Button size="xs" variant="outline" aria-pressed={checkpoint.id === selected} onClick={() => onCompare(checkpoint.id)}>{t('timeline.compare')}</Button>
            {onRestore && <Button size="xs" variant="outline" onClick={() => onRestore(checkpoint.id)}>{t('timeline.restore')}</Button>}
          </div>
        </li>
      ))}
    </ol>
  );
}
