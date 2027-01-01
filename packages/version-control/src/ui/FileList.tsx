import { Badge } from 'design-kit/core/display/badge';
import { Checkbox } from 'design-kit/core/inputs/checkbox';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Toggle, ToggleGroup } from 'design-kit/core/inputs/toggle';
import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import type { ReviewSession, ReviewState } from '../review/reviewSession';
import { KIND_COLOR } from './ChangeCard';
import type { Translate } from './messages';

type Filter = 'all' | 'open' | 'rejected';

export function FileList({ session, state, active, onOpen, deciding, t }: { session: ReviewSession; state: ReviewState; active: string | undefined; onOpen: (path: string) => void; /** 변경마다 정하는 중인지. 아니면 거르개와 진행을 보이지 않는다 */ deciding: boolean; t: Translate }) {
  const [filter, setFilter] = useState<Filter>('all');
  const files = state.files.map((review) => {
    const decisions = state.decisions.get(review.entry.path);
    return { review, decided: decisions?.size ?? 0, rejected: [...(decisions?.values() ?? [])].includes('rejected') };
  });
  const matches: Record<Filter, typeof files> = { all: files, open: files.filter(({ review, decided }) => decided < review.changes.length), rejected: files.filter((file) => file.rejected) };
  return (
    <aside className="dd-vc-files" aria-label={t('files')}>
      {deciding && (
        <ToggleGroup value={[filter]} onValueChange={([next]) => next && setFilter(next as Filter)} aria-label={t('files')}>
          {(['all', 'open', 'rejected'] as const).map((name) => (
            <Toggle key={name} value={name}>
              {t(`filter.${name}`)} {matches[name].length}
            </Toggle>
          ))}
        </ToggleGroup>
      )}
      {matches[filter].length === 0 && <p className="dd-vc-muted">{t('filter.empty')}</p>}
      <ul>
        {matches[filter].map(({ review: { entry, changes, brokenLinks }, decided }) => {
          const slash = entry.path.lastIndexOf('/');
          return (
            <li key={entry.path} data-active={entry.path === active || undefined} data-viewed={state.viewed.has(entry.path) || undefined}>
              <Pressable aria-current={entry.path === active || undefined} onClick={() => onOpen(entry.path)}>
                <span className="dd-vc-file-name" data-kind={entry.kind}>{entry.path.slice(slash + 1)}</span>
                <span className="dd-vc-file-folder">{entry.oldPath ? t('file.movedFrom', { path: entry.oldPath }) : entry.path.slice(0, Math.max(0, slash))}</span>
                <span className="dd-vc-file-state">
                  <Badge variant={KIND_COLOR[entry.kind]}>{t(`kind.${entry.kind}`)}</Badge>
                  {deciding ? <span title={t('file.progress', { decided, total: changes.length })}>{decided}/{changes.length}</span> : <span>{t('changes', { total: changes.length })}</span>}
                  {brokenLinks.length > 0 && <TriangleAlert size={13} aria-label={t('file.brokenLinks')} />}
                </span>
              </Pressable>
              {deciding && <Checkbox aria-label={`${entry.path} ${t('file.viewed')}`} title={t('file.viewed')} checked={state.viewed.has(entry.path)} onCheckedChange={(viewed) => session.setViewed(entry.path, viewed)} />}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
