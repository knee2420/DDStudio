import type { Anchor, CommentThread } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useMemo } from 'react';
import { setHighlight } from '../../../../base/browser/highlights';
import { useObservable } from '../../../../base/browser/useObservable';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { ScrollMap } from '../../../../editor/browser/scrollMap';
import { useAnchorPlaces, type AnchorPlace } from '../../../../editor/browser/useAnchorRanges';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { Icon } from '../../../../workbench/browser/icons';
import { ContinueHere, ShowComments } from '../common/comments';
import { ICommentsService, type CommentDraftPlace } from '../common/commentsService';
import { AnchoredPopover } from '../../../browser/anchoredPopover';
import { Composer } from './composer';
import { Avatar, roleOf, ThreadView } from './threadView';

const NONE: readonly (Anchor | null)[] = [];
const PIN_HEIGHT = 26;
const PIN_GAP = 6;
const PIN_COLUMN = 48;
const SCROLL_GUTTER = 28;
const WIDTH = 344;
/** 여기를 눌러도 창을 닫지 않는다 */
const INSIDE = '.app-comment-pin, .app-comments';

function useThreadPlaces({ model, view }: DocumentLayerProps): { thread: CommentThread; place: AnchorPlace }[] {
  const threads = useObservable(useService(ICommentsService).of(model.uri));
  const open = useMemo(() => threads.filter((thread) => thread.resolvedAt === null && thread.anchor !== null), [threads]);
  const anchors = useMemo(() => (open.length === 0 ? NONE : open.map((thread) => thread.anchor)), [open]);
  const places = useAnchorPlaces(view, anchors);
  return open.flatMap((thread, index) => (places[index] ? [{ thread, place: places[index] }] : []));
}

/** 댓글이 달린 글을 칠하고, 줄 옆에 핀을 꽂는다. 핀을 누르면 그 자리에서 읽고 답한다 */
export function CommentLayer(props: DocumentLayerProps) {
  const { model, view } = props;
  const comments = useService(ICommentsService);
  const telemetry = useService(ITelemetryService);
  const progress = useObservable(comments.progress);
  const active = useObservable(comments.active);
  const draft = useObservable(comments.draft);
  const placed = useThreadPlaces(props);
  const own = draft?.uri === model.uri ? draft : null;
  const draftAnchors = useMemo(() => (own?.anchor ? [own.anchor] : NONE), [own]);
  const draftPlace = useAnchorPlaces(view, draftAnchors)[0] ?? null;

  useEffect(() => {
    const highlights = [
      setHighlight('app-comment', view, placed.filter(({ thread }) => thread.threadId !== active).map(({ place }) => place.range)),
      setHighlight('app-comment-active', view, [...placed.filter(({ thread }) => thread.threadId === active).map(({ place }) => place.range), ...(own && draftPlace ? [draftPlace.range] : [])]),
    ];
    return () => highlights.forEach((highlight) => highlight.dispose());
  });

  const layoutStartedAt = telemetry.enabled && placed.length > 0 ? performance.now() : 0;
  const content = view.element.querySelector('.bn-block-group, .dd-outline-tree, .dd-outline, .bn-editor');
  const outer = view.element.getBoundingClientRect();
  const textRight = content ? content.getBoundingClientRect().right - outer.left + view.element.scrollLeft : outer.width;
  const maxLeft = Math.max(8, outer.width - PIN_COLUMN - SCROLL_GUTTER);
  const gutterLeft = content ? Math.max(8, Math.min(textRight + 16, maxLeft)) : maxLeft;
  const shown = placed.find(({ thread }) => thread.threadId === active);
  // 같은 줄이나 가까운 줄의 핀은 오른쪽 여백 열을 유지한 채 아래로 비킨다
  const ordered = [...placed].sort((a, b) => a.place.top - b.place.top);
  let nextTop = -Infinity;
  const positioned = ordered.map((item) => {
    const top = Math.max(item.place.top - 2, nextTop);
    nextTop = top + PIN_HEIGHT + PIN_GAP;
    return { ...item, top };
  });
  if (layoutStartedAt > 0) telemetry.observe('features.comments.layout', performance.now() - layoutStartedAt, { about: { pins: placed.length } });
  const popoverLeft = Math.max(8, gutterLeft - WIDTH - 8);
  return (
    <>
      {positioned.map(({ thread, top }) => {
        const roles = [...new Set(thread.comments.map(roleOf))].slice(-2);
        const working = progress.get(thread.threadId);
        return (
          <button
            key={thread.threadId}
            type="button"
            className="app-comment-pin"
            data-active={thread.threadId === active || undefined}
            data-working={working !== undefined || undefined}
            aria-label={`댓글: ${thread.comments[0]!.text}`}
            title={working?.text ?? `댓글 ${thread.comments.length}개`}
            style={{ top, left: gutterLeft }}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => comments.setActive(thread.threadId === active ? null : thread.threadId)}
          >
            {roles.map((role) => <Avatar key={role} role={role} />)}
          </button>
        );
      })}
      {shown && <AnchoredPopover key={shown.thread.threadId} view={view} place={shown.place} left={popoverLeft} width={WIDTH} inside={INSIDE} label="댓글" onClose={() => comments.setActive(null)}><ThreadPopup thread={shown.thread} /></AnchoredPopover>}
      {own && <AnchoredPopover key="draft" view={view} place={draftPlace} left={popoverLeft} width={WIDTH} inside={INSIDE} label="새 댓글" onClose={() => comments.cancelDraft()}><NewThread draft={own} /></AnchoredPopover>}
    </>
  );
}

export function ThreadPopup({ thread }: { thread: CommentThread }) {
  const comments = useService(ICommentsService);
  const commands = useService(ICommandService);
  return (
    <>
      <header className="app-comment-head">
        <strong>댓글</strong>
        <ThreadActions thread={thread} />
        <Button size="xs" variant="ghost" aria-label="오른쪽 칸에서 크게 보기" title="오른쪽 칸에서 크게 보기" onClick={() => commands.run(ShowComments, { threadId: thread.threadId })}><Icon name="panel-right" size={12} /></Button>
        <Button size="xs" variant="ghost" aria-label="닫기" onClick={() => comments.setActive(null)}><Icon name="close" size={12} /></Button>
      </header>
      <ThreadView thread={thread} autoFocus />
    </>
  );
}

export function ThreadActions({ thread }: { thread: CommentThread }) {
  const comments = useService(ICommentsService);
  const notifications = useService(INotificationService);
  const isResolved = thread.resolvedAt !== null;
  const run = (work: Promise<void>) => void work.catch((error: unknown) => notifications.error(error));
  return (
    <>
      <Button size="xs" variant="ghost" aria-label={isResolved ? '다시 열기' : '마무리'} title={isResolved ? '다시 열기' : '마무리'} aria-pressed={isResolved} onClick={() => run(comments.resolve(thread.threadId, !isResolved))}><Icon name="check" size={12} /></Button>
      <Button size="xs" variant="ghost" aria-label="묶음 지우기" title="묶음 지우기" onClick={() => run(comments.remove(thread.threadId))}><Icon name="trash" size={12} /></Button>
    </>
  );
}

export function NewThread({ draft }: { draft: CommentDraftPlace }) {
  const comments = useService(ICommentsService);
  const commands = useService(ICommandService);
  const { uri, anchor, quote } = draft;
  return (
    <>
      <header className="app-comment-head"><strong>{anchor ? '댓글' : '문서 전체에 댓글'}</strong><Button size="xs" variant="ghost" aria-label="닫기" onClick={() => comments.cancelDraft()}><Icon name="close" size={12} /></Button></header>
      {quote && <blockquote className="app-comment-quote">{quote}</blockquote>}
      <Composer autoFocus label="댓글" submitLabel="달기" onContinue={(written) => commands.run(ContinueHere, { uri, anchor, ...written })} onSubmit={(written) => comments.open({ uri, anchor, quote, ...written })} />
    </>
  );
}

export function CommentScrollMap(props: DocumentLayerProps) {
  const comments = useService(ICommentsService);
  const marks = useThreadPlaces(props).map(({ thread, place }) => ({ id: thread.threadId, position: place.position, tone: 'warning' as const, label: thread.comments[0]!.text, onOpen: () => { props.view.show(place.range); comments.setActive(thread.threadId); } }));
  return <ScrollMap label="댓글이 달린 자리" marks={marks} />;
}
