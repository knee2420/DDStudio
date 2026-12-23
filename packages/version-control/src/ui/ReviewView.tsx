import { Button } from 'design-kit/core/inputs/button';
import { Toggle, ToggleGroup } from 'design-kit/core/inputs/toggle';
import { ArrowDown, ArrowUp, TriangleAlert, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import type { Decision, ReviewSession } from '../review/reviewSession';
import type { FileOperation, FileReview } from '../contract/types';
import { ChangeCard } from './ChangeCard';
import { FileList } from './FileList';
import { viewFor } from './formats/index';
import type { FormatView } from './formatView';
import { messagesFor, type Language } from './messages';
import { ReviewContext, useReview } from './reviewContext';
import { SourceBody } from './SourceBody';
import './review.css';

export interface ReviewViewProps {
  session: ReviewSession;
  /** Markdown을 읽는 모양으로 그린다. 앱이 편집기를 읽기 전용으로 넣어 준다. 없으면 글자 그대로 보인다 */
  renderMarkdown?: (markdown: string) => ReactNode;
  /** 앱이 더한 형식의 화면. createVersionControl의 formats와 id로 짝을 짓는다 */
  views?: readonly FormatView[];
  /** 거절한 것을 파일에 반영할 때. 없으면 아래 막대가 보이지 않는다 */
  onApply?: (operations: FileOperation[]) => void;
  /** 보기만 하고 정하지 않는다 */
  readOnly?: boolean;
  theme?: 'light' | 'dark';
  language?: Language;
}

const NO_VIEWS: readonly FormatView[] = [];

/** 바뀐 파일을 훑으며 변경마다 받을지 되돌릴지 정하는 화면 */
export function ReviewView({ session, renderMarkdown, views = NO_VIEWS, onApply, readOnly = false, theme = 'light', language = 'ko' }: ReviewViewProps) {
  const state = useSyncExternalStore(session.subscribe, session.getState);
  const t = useMemo(() => messagesFor(language), [language]);
  const [selected, setSelected] = useState<{ path?: string; change: string | null }>({ change: null });
  const [view, setView] = useState<'document' | 'source'>('document');
  const [layout, setLayout] = useState<'split' | 'unified'>('unified');
  const root = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const jump = useRef(false);

  const review = state.files.find((file) => file.entry.path === selected.path) ?? state.files[0];
  const path = review?.entry.path;
  const all = useMemo(() => state.files.flatMap((file) => orderedChanges(file, views).map((change) => ({ path: file.entry.path, change }))), [state.files, views]);
  const decided = [...state.decisions.values()].reduce((sum, file) => sum + file.size, 0);
  const rejected = [...state.decisions.values()].reduce((sum, file) => sum + [...file.values()].filter((decision) => decision === 'rejected').length, 0);

  const go = (step: 1 | -1) => {
    if (all.length === 0) return;
    const at = all.findIndex((item) => item.path === path && item.change === selected.change);
    const firstHere = all.findIndex((item) => item.path === path);
    const next = at >= 0 ? at + step : step > 0 ? firstHere : firstHere - 1;
    jump.current = true;
    setSelected(all[(next + all.length) % all.length]!);
  };
  useEffect(() => {
    if (!jump.current || selected.change === null) return;
    jump.current = false;
    content.current?.querySelector(`[data-change="${CSS.escape(selected.change)}"]`)?.scrollIntoView({ block: 'center' });
  }, [selected]);

  const decide = (decision: Decision) => {
    if (!readOnly && path && selected.change !== null) session.decide(path, [selected.change], decision);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement).closest('input, textarea, [contenteditable="true"]')) return;
    // 한글 자판에서도 같은 자리의 글쇠로 움직인다
    const run = { KeyJ: () => go(1), KeyK: () => go(-1), KeyA: () => decide('accepted'), KeyR: () => decide('rejected'), KeyU: () => !readOnly && session.undo() }[event.code];
    if (!run) return;
    event.preventDefault();
    run();
  };

  if (!review || !path) return <p className="dd-vc-empty">{t('noChanges')}</p>;
  const { view: format } = viewOf(review, views);
  const canSwitch = format.Body !== undefined && !format.noSource;
  const source = !format.Body || (canSwitch && view === 'source');
  const context = { session, state, review, current: selected.change, setCurrent: (change: string) => setSelected({ path, change }), t, theme, layout, readOnly, renderMarkdown };
  return (
    <ReviewContext value={context}>
      <div ref={root} className="dd-vc-review" data-dd-kit tabIndex={-1} onKeyDown={onKeyDown}>
        <header className="dd-vc-toolbar">
          <strong role="status">{t('progress', { total: all.length, decided })}</strong>
          <Button size="xs" variant="outline" onClick={() => go(-1)}><ArrowUp size={12} aria-hidden />{t('previous')}</Button>
          <Button size="xs" variant="outline" onClick={() => go(1)}><ArrowDown size={12} aria-hidden />{t('next')}</Button>
          <span className="dd-vc-space" />
          {!readOnly && (
            <>
              <Button size="xs" variant="ghost" disabled={!state.canUndo} onClick={() => session.undo()}><Undo2 size={12} aria-hidden />{t('undo')}</Button>
              <Button size="xs" variant="outline" onClick={() => session.decideAll('accepted')}>{t('acceptAll')}</Button>
              <Button size="xs" variant="outline" onClick={() => session.decideAll('rejected')}>{t('rejectAll')}</Button>
            </>
          )}
        </header>
        <FileList session={session} state={state} active={path} onOpen={(next) => {
          setSelected({ path: next, change: null });
          content.current?.scrollTo({ top: 0 });
        }} t={t} />
        <main className="dd-vc-file" aria-label={path}>
          <header className="dd-vc-toolbar">
            <strong className="dd-vc-path">{path}</strong>
            <span className="dd-vc-space" />
            {canSwitch && (
              <ToggleGroup value={[view]} onValueChange={([next]) => next && setView(next as typeof view)} aria-label={t('view')}>
                <Toggle value="document">{t('view.document')}</Toggle>
                <Toggle value="source">{t('view.source')}</Toggle>
              </ToggleGroup>
            )}
            {source && (
              <ToggleGroup value={[layout]} onValueChange={([next]) => next && setLayout(next as typeof layout)} aria-label={t('layout')}>
                <Toggle value="unified">{t('layout.unified')}</Toggle>
                <Toggle value="split">{t('layout.split')}</Toggle>
              </ToggleGroup>
            )}
            {!readOnly && (
              <>
                <Button size="xs" variant="outline" onClick={() => session.decide(path, 'all', 'accepted')}>{t('acceptFile')}</Button>
                <Button size="xs" variant="outline" onClick={() => session.decide(path, 'all', 'rejected')}>{t('rejectFile')}</Button>
              </>
            )}
          </header>
          <div ref={content} className="dd-vc-content">
            {review.reason && <p className="dd-vc-file-reason"><strong>{t('file.reason')}</strong> {review.reason}</p>}
            {review.brokenLinks.length > 0 && (
              <p className="dd-vc-warning" role="alert"><TriangleAlert size={14} aria-hidden /> {t('file.brokenLinks')}: {review.brokenLinks.join(', ')}</p>
            )}
            <FileChanges key={path} review={review} views={views} source={source} />
          </div>
        </main>
        {onApply && !readOnly && (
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

const viewOf = (review: FileReview, views: readonly FormatView[]) => viewFor(review.body, [review.before, review.after], views);

/** 형식의 화면이 보여 주는 변경. 화면이 없는 형식은 원문의 줄에 붙은 것만 보인다 */
function shownInside(review: FileReview, views: readonly FormatView[]): string[] {
  if (viewOf(review, views).registered) return [...review.shown];
  return typeof (review.after ?? review.before) === 'string' ? [...new Set(review.lines.map((line) => line.change))] : [];
}
const outside = (review: FileReview, views: readonly FormatView[]) => {
  const inside = new Set(shownInside(review, views));
  return review.changes.filter((change) => !inside.has(change.id));
};

/** 화면에 놓인 순서. 파일 전체에 관한 것이 맨 위에 있다 */
const orderedChanges = (review: FileReview, views: readonly FormatView[]) => [...outside(review, views).map((change) => change.id), ...shownInside(review, views)];

function FileChanges({ review, views, source }: { review: FileReview; views: readonly FormatView[]; source: boolean }) {
  const { t } = useReview();
  const { view } = viewOf(review, views);
  const Shown = source ? (view.Source ?? SourceBody) : view.Body!;
  return (
    <>
      {outside(review, views).map((change) => (
        <ChangeCard key={change.id} id={change.id} note={change.label || (change.target === 'format' ? t(review.onlyHidden ? 'format.hidden' : 'format.detail') : undefined)} />
      ))}
      <Shown body={review.body} />
    </>
  );
}
