import { Button } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Toggle, ToggleGroup } from 'design-kit/core/inputs/toggle';
import { ArrowDown, ArrowUp, TriangleAlert, Undo2 } from 'lucide-react';
import { useCallback, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent } from 'react';
import type { Decision, ReviewSession } from '../review/reviewSession';
import type { FileOperation, FileReview, ReviewChange } from '../contract/types';
import { ChangeActions, ChangeCard, KIND_COLOR } from './ChangeCard';
import { useChangePlaces, useJump } from './changePlaces';
import { FileList } from './FileList';
import { viewFor } from './formats/index';
import type { FormatView } from './formatView';
import { messagesFor, type Language } from './messages';
import { ReviewContext, type ReviewContextValue } from './reviewContext';
import { SourceBody } from './SourceBody';
import './review.css';

export interface ReviewViewProps {
  session: ReviewSession;
  /** 형식마다의 화면. 앱이 그 파일을 여는 편집기를 끼운다. 없는 형식은 원문으로 보인다 */
  views?: readonly FormatView[];
  /** 거절한 것을 파일에 반영할 때. 없으면 아래 막대가 보이지 않는다 */
  onApply?: (operations: FileOperation[]) => void;
  /** 보기만 하고 정하지 않는다 */
  readOnly?: boolean;
  /** decide는 변경마다 수락·거절을 고른 뒤 한꺼번에 반영한다. revert는 되돌리기만 있고, 누르면 그것만 바로 onApply로 넘긴다 */
  mode?: 'decide' | 'revert';
  theme?: 'light' | 'dark';
  language?: Language;
}

const NO_VIEWS: readonly FormatView[] = [];
const NONE: readonly string[] = [];

/** 바뀐 파일을 훑는 화면. 문서는 앱이 끼운 원래 편집기의 모양 그대로 견준다 */
export function ReviewView({ session, views = NO_VIEWS, onApply, readOnly = false, mode = 'decide', theme = 'light', language = 'ko' }: ReviewViewProps) {
  const state = useSyncExternalStore(session.subscribe, session.getState);
  const t = useMemo(() => messagesFor(language), [language]);
  const [selected, setSelected] = useState<{ path?: string; change: string | null }>({ change: null });
  const [view, setView] = useState<'document' | 'source'>('document');
  const [layout, setLayout] = useState<'split' | 'unified'>('split');
  const [missing, setMissingIn] = useState<{ path?: string; ids: readonly string[] }>({ ids: NONE });
  const content = useRef<HTMLDivElement>(null);
  const jump = useJump(content);

  const deciding = !readOnly && mode === 'decide';
  const review = state.files.find((file) => file.entry.path === selected.path) ?? state.files[0];
  const path = review?.entry.path;
  const setMissing = useCallback((ids: readonly string[]) => setMissingIn((before) => (before.path === path && before.ids.join('\n') === ids.join('\n') ? before : { path, ids })), [path]);
  const outsideOf = (file: FileReview) => outside(file, showing(file, views, view), file.entry.path === missing.path ? missing.ids : NONE);
  const all = state.files.flatMap((file) => ordered(file, showing(file, views, view), outsideOf(file)).map((change) => ({ path: file.entry.path, change })));
  const decided = [...state.decisions.values()].reduce((sum, file) => sum + file.size, 0);
  const rejected = [...state.decisions.values()].reduce((sum, file) => sum + [...file.values()].filter((decision) => decision === 'rejected').length, 0);

  const current = path !== undefined && review!.changes.some(({ id }) => id === selected.change) ? selected.change : null;
  const format = review ? showing(review, views, view) : null;
  const places = useChangePlaces(content, `${path}:${format?.kind}:${layout}`);

  const open = (item: { path: string; change: string }) => {
    setSelected(item);
    jump(item.change);
  };
  const go = (step: 1 | -1) => {
    if (all.length === 0) return;
    const at = all.findIndex((item) => item.path === path && item.change === current);
    const firstHere = all.findIndex((item) => item.path === path);
    const next = at >= 0 ? at + step : step > 0 ? Math.max(0, firstHere) : firstHere - 1;
    open(all[(next + all.length) % all.length]!);
  };
  const decide = (decision: Decision) => {
    if (deciding && path && current !== null) session.decide(path, [current], decision);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement).closest('input, textarea, [contenteditable="true"]')) return;
    // 한글 자판에서도 같은 자리의 글쇠로 움직인다
    const run = { KeyJ: () => go(1), KeyK: () => go(-1), KeyA: () => decide('accepted'), KeyR: () => decide('rejected'), KeyU: () => deciding && session.undo() }[event.code];
    if (!run) return;
    event.preventDefault();
    run();
  };

  if (!review || !path || !format) return <p className="dd-vc-empty">{t('noChanges')}</p>;
  const revert = (changeIds: readonly string[] | 'all') => {
    session.decide(path, changeIds, 'rejected');
    const operations = session.operations();
    // 반영하지 못하더라도 고른 것이 남아 다음에 함께 되돌아가지 않게 한다
    session.undo();
    onApply?.(operations);
  };
  const setCurrent = (change: string) => setSelected({ path, change });
  const isStill = readOnly || (mode === 'revert' && !onApply);
  const hasReasons = review.changes.some(({ reason }) => reason);
  const context: ReviewContextValue = {
    session, state, review, current, setCurrent, t, theme, layout, setMissing,
    readOnly: isStill,
    ...(!deciding && !isStill && { revert }),
    ...((!isStill || hasReasons) && { action: (id: string) => <ChangeActions id={id} /> }),
    actionWidth: (isStill ? 0 : deciding ? 60 : 32) + (hasReasons ? 24 : 0),
  };
  const byId = new Map(review.changes.map((change) => [change.id, change]));
  const cards = outsideOf(review);
  const reason = current === null ? undefined : byId.get(current)?.reason;
  const onClick = (event: MouseEvent) => {
    const change = (event.target as Element).closest<HTMLElement>('[data-change]')?.dataset.change;
    if (change !== undefined && change !== current) setCurrent(change);
  };
  return (
    <ReviewContext value={context}>
      <div className="dd-vc-review" data-dd-kit data-deciding={deciding || undefined} data-single={(!deciding && state.files.length === 1) || undefined} tabIndex={-1} onKeyDown={onKeyDown}>
        {deciding && (
          <header className="dd-vc-toolbar">
            <strong role="status">{t('progress', { total: all.length, decided })}</strong>
            <span className="dd-vc-space" />
            <Button size="xs" variant="ghost" disabled={!state.canUndo} onClick={() => session.undo()}><Undo2 size={12} aria-hidden />{t('undo')}</Button>
            <Button size="xs" variant="outline" onClick={() => session.decideAll('accepted')}>{t('acceptAll')}</Button>
            <Button size="xs" variant="outline" onClick={() => session.decideAll('rejected')}>{t('rejectAll')}</Button>
          </header>
        )}
        {(deciding || state.files.length > 1) && <FileList session={session} state={state} active={path} deciding={deciding} onOpen={(next) => {
          setSelected({ path: next, change: null });
          content.current?.scrollTo({ top: 0 });
        }} t={t} />}
        <main className="dd-vc-file" aria-label={path}>
          <header className="dd-vc-toolbar">
            <strong className="dd-vc-path">{review.entry.oldPath ? `${review.entry.oldPath} → ${path}` : path}</strong>
            <span className="dd-vc-muted" role={deciding ? undefined : 'status'}>{t('changes', { total: review.changes.length })}</span>
            <Button size="xs" variant="outline" disabled={all.length === 0} onClick={() => go(-1)}><ArrowUp size={12} aria-hidden />{t('previous')}</Button>
            <Button size="xs" variant="outline" disabled={all.length === 0} onClick={() => go(1)}><ArrowDown size={12} aria-hidden />{t('next')}</Button>
            <span className="dd-vc-space" />
            {format.canSwitch && (
              <ToggleGroup value={[view]} onValueChange={([next]) => next && setView(next as typeof view)} aria-label={t('view')}>
                <Toggle value="document">{t(format.isPicture ? 'view.picture' : 'view.document')}</Toggle>
                <Toggle value="source">{t('view.source')}</Toggle>
              </ToggleGroup>
            )}
            {format.kind !== 'picture' && (
              <ToggleGroup value={[layout]} onValueChange={([next]) => next && setLayout(next as typeof layout)} aria-label={t('layout')}>
                <Toggle value="split">{t('layout.split')}</Toggle>
                <Toggle value="unified">{t('layout.unified')}</Toggle>
              </ToggleGroup>
            )}
            {context.revert && <Button size="xs" variant="outline" onClick={() => revert('all')}><Undo2 size={12} aria-hidden />{t('revertFile')}</Button>}
            {deciding && (
              <>
                <Button size="xs" variant="outline" onClick={() => session.decide(path, 'all', 'accepted')}>{t('acceptFile')}</Button>
                <Button size="xs" variant="outline" onClick={() => session.decide(path, 'all', 'rejected')}>{t('rejectFile')}</Button>
              </>
            )}
          </header>
          {reason && <p className="dd-vc-now" aria-live="polite">{reason}</p>}
          <div className="dd-vc-body">
            <div ref={content} className="dd-vc-content" onClick={onClick}>
              {(review.reason || review.brokenLinks.length > 0 || cards.length > 0) && (
                <div className="dd-vc-notes">
                  {review.reason && <p className="dd-vc-file-reason"><strong>{t('file.reason')}</strong> {review.reason}</p>}
                  {review.brokenLinks.length > 0 && (
                    <p className="dd-vc-warning" role="alert"><TriangleAlert size={14} aria-hidden /> {t('file.brokenLinks')}: {review.brokenLinks.join(', ')}</p>
                  )}
                  {cards.map((change) => (
                    <ChangeCard key={change.id} id={change.id} note={change.label || (change.target === 'format' ? t(review.onlyHidden ? 'format.hidden' : 'format.detail') : undefined)} />
                  ))}
                </div>
              )}
              {format.Body ? <format.Body key={path} body={review.body} /> : <SourceBody key={path} />}
            </div>
            <div className="dd-vc-ruler" aria-hidden>
              {places.map(({ change, ratio }) => (
                <Pressable key={change} tabIndex={-1} data-tone={KIND_COLOR[byId.get(change)?.kind ?? 'modified']} data-current={change === current || undefined} title={byId.get(change)?.label} style={{ top: `${ratio * 100}%` }} onClick={() => open({ path, change })} />
              ))}
            </div>
          </div>
        </main>
        {onApply && deciding && (
          <footer className="dd-vc-toolbar">
            <span className="dd-vc-muted">{rejected === 0 ? t('apply.none') : t('shortcuts')}</span>
            <span className="dd-vc-space" />
            <Button variant="danger" size="sm" disabled={rejected === 0} onClick={() => onApply(session.operations())}>{t('apply', { count: rejected })}</Button>
          </footer>
        )}
      </div>
    </ReviewContext>
  );
}

interface Showing {
  kind: 'document' | 'picture' | 'source';
  Body?: FormatView['Body'];
  isPicture: boolean;
  canSwitch: boolean;
}
/** 이 파일을 지금 무엇으로 보일지 */
function showing(review: FileReview, views: readonly FormatView[], wanted: 'document' | 'source'): Showing {
  const found = viewFor(review, views);
  if (!found) return { kind: 'source', isPicture: false, canSwitch: false };
  const { isPicture = false, noSource = false, Body } = found;
  if (wanted === 'source' && !noSource) return { kind: 'source', isPicture, canSwitch: true };
  return { kind: isPicture ? 'picture' : 'document', Body, isPicture, canSwitch: !noSource };
}

const WHOLE = new Set(['file', 'path', 'format']);
const insideOf = (review: FileReview, { kind }: Showing): readonly string[] =>
  kind === 'document' ? review.shown : kind === 'source' && typeof (review.after ?? review.before) === 'string' ? [...new Set(review.lines.map((line) => line.change))] : NONE;

/** 화면 안에 자리가 없어 위에 카드로 보일 변경 */
function outside(review: FileReview, format: Showing, missing: readonly string[]): ReviewChange[] {
  const inside = new Set(insideOf(review, format));
  if (format.kind === 'document') for (const id of missing) inside.delete(id);
  // 그림으로 볼 때는 원문에서 정할 수 있는 변경을 하나씩 늘어놓지 않는다
  return review.changes.filter(({ id, target }) => !inside.has(id) && !(format.kind === 'picture' && format.canSwitch && !WHOLE.has(target)));
}
/** 화면에 놓인 순서. 파일 전체에 관한 것이 맨 위에 있다 */
function ordered(review: FileReview, format: Showing, cards: readonly ReviewChange[]): string[] {
  const above = cards.map(({ id }) => id);
  return [...above, ...insideOf(review, format).filter((id) => !above.includes(id))];
}
