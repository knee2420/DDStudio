import { Button } from 'design-kit/core/inputs/button';
import { Toggle, ToggleGroup } from 'design-kit/core/inputs/toggle';
import { ArrowDown, ArrowUp, TriangleAlert, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import type { Decision, ReviewSession } from '../core/reviewSession';
import type { FileOperation, FileReview } from '../core/types';
import { ChangeCard } from './ChangeCard';
import { BinaryBody, JsonBody, PropertiesBody } from './DataBody';
import { DocumentBody } from './DocumentBody';
import { FileList } from './FileList';
import { messagesFor, type Language } from './messages';
import { OutlineBody } from './OutlineBody';
import { ReviewContext, useReview } from './reviewContext';
import { SourceBody } from './SourceBody';
import './review.css';

export interface ReviewViewProps {
  session: ReviewSession;
  /** Markdown을 읽는 모양으로 그린다. 앱이 편집기를 읽기 전용으로 넣어 준다. 없으면 글자 그대로 보인다 */
  renderMarkdown?: (markdown: string) => ReactNode;
  /** 거절한 것을 파일에 반영할 때. 없으면 아래 막대가 보이지 않는다 */
  onApply?: (operations: FileOperation[]) => void;
  /** 보기만 하고 정하지 않는다 */
  readOnly?: boolean;
  theme?: 'light' | 'dark';
  language?: Language;
}

/** 바뀐 파일을 훑으며 변경마다 받을지 되돌릴지 정하는 화면 */
export function ReviewView({ session, renderMarkdown, onApply, readOnly = false, theme = 'light', language = 'ko' }: ReviewViewProps) {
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
  const all = useMemo(() => state.files.flatMap((file) => orderedChanges(file).map((change) => ({ path: file.entry.path, change }))), [state.files]);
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
  const hasDocument = review.body.type !== 'text';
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
            {hasDocument && review.body.type !== 'binary' && (
              <ToggleGroup value={[view]} onValueChange={([next]) => next && setView(next as typeof view)} aria-label={t('view')}>
                <Toggle value="document">{t('view.document')}</Toggle>
                <Toggle value="source">{t('view.source')}</Toggle>
              </ToggleGroup>
            )}
            {(!hasDocument || view === 'source') && (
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
            <FileChanges key={path} review={review} source={hasDocument && view === 'source'} />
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

const isWhole = (change: FileReview['changes'][number]) => change.target === 'file' || change.target === 'path' || change.target === 'format' || change.id === 'title';

/** 화면에 놓인 순서. 파일 전체에 관한 것이 맨 위에 있다 */
function orderedChanges({ changes, body }: FileReview): string[] {
  const rows = body.type === 'binary' ? [] : [...('properties' in body ? body.properties : []), ...body.rows];
  return [...new Set([...changes.filter(isWhole).map((change) => change.id), ...rows.flatMap((row) => row.change ?? [])])];
}

function FileChanges({ review, source }: { review: FileReview; source: boolean }) {
  const { t } = useReview();
  const { body } = review;
  return (
    <>
      {review.changes.filter(isWhole).map((change) => (
        <ChangeCard key={change.id} id={change.id} note={change.target === 'format' ? change.label || t(review.changes.length === 1 && body.type !== 'binary' && !('properties' in body) ? 'format.hidden' : 'format.detail') : change.label} />
      ))}
      {/* 속성은 원문에서도 여기서 정한다 */}
      {'properties' in body && body.properties.length > 0 && <PropertiesBody rows={body.properties} />}
      {body.type === 'binary' ? <BinaryBody body={body} /> : source ? <SourceBody body={body} /> : <Body body={body} />}
    </>
  );
}

function Body({ body }: { body: Exclude<FileReview['body'], { type: 'binary' }> }) {
  switch (body.type) {
    case 'text':
      return <SourceBody body={body} />;
    case 'document':
      return <DocumentBody body={body} />;
    case 'outline':
      return <OutlineBody body={body} />;
    case 'json':
      return <JsonBody rows={body.rows} />;
  }
}
