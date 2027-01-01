import { SessionStatusDot } from 'agent-ui/react';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { KEEP_SELECTION } from 'editor-blocknote/light';
import { type CSSProperties, useEffect, useMemo, useState } from 'react';
import { setHighlight } from '../../../../base/browser/highlights';
import { useObservable } from '../../../../base/browser/useObservable';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { lineEndOf, useAnchorPlaces } from '../../../../editor/browser/useAnchorRanges';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { IReviewService } from '../../../../workbench/contrib/review/common/review';
import type { InlineSession } from '../common/inlineSession';
import { frontOf, ISessionTabs } from '../common/sessionTabs';

const HEIGHT = 20;
const WIDTH = 132;
/** 메모의 번호가 놓일 자리를 비운다 */
const BESIDE_NOTE = 26;
/** 고친 곳 옆의 승인·거절 단추가 차지하는 폭과 높이 */
const REVIEW_BUTTONS = { width: 76, height: 24 };

/** 문서에서 바로 시킨 자리마다 옅게 칠하고 그 줄의 오른쪽 끝에 이름표를 둔다. 누르면 그 세션이 대화 칸의 탭으로 열린다 */
export function SessionMarks({ model, view }: DocumentLayerProps) {
  const tabs = useService(ISessionTabs);
  const telemetry = useService(ITelemetryService);
  const all = useObservable(tabs.sessions);
  const front = frontOf(useObservable(tabs.tabs));
  const own = useMemo(() => all.filter(({ uri, isMarked, meta }) => uri === model.uri && isMarked && meta.place?.anchor), [all, model]);
  const key = JSON.stringify(own.map(({ meta }) => meta.place!.anchor));
  // 상태만 바뀌었으면 자리를 다시 재지 않는다
  const anchors = useMemo(() => own.map(({ meta }) => meta.place!.anchor), [key]);
  const places = useAnchorPlaces(view, anchors);
  const placed = own.flatMap((session, index) => (places[index] ? [{ session, place: places[index] }] : []));
  useEffect(() => {
    const rangesOf = (isFront: boolean) => placed.filter(({ session }) => (session.id === front) === isFront).map(({ place }) => place.range);
    const shown = [setHighlight('app-session', view, rangesOf(false)), setHighlight('app-session-active', view, rangesOf(true))];
    return () => shown.forEach((highlight) => highlight.dispose());
  });

  const hunks = useObservable(useService(IReviewService).reviewOf(model.uri))?.hunks;
  const hunkPlaces = useAnchorPlaces(view, useMemo(() => (hunks ?? []).map(({ target }) => target.anchor), [hunks]));
  const isDragging = useDragging();
  const content = view.element.querySelector('.bn-block-group, .dd-outline-tree, .dd-outline, .bn-editor');
  const textRight = content ? content.getBoundingClientRect().right - view.element.getBoundingClientRect().left + view.element.scrollLeft : view.element.clientWidth - HEIGHT;
  const startedAt = telemetry.enabled && placed.length > 0 ? performance.now() : 0;
  const taken: { top: number; isSmall: boolean }[] = [];
  const marks = placed
    .map(({ session, place }) => ({ session, end: lineEndOf(view, place) }))
    .sort((a, b) => a.end.top - b.end.top || a.session.updatedAt - b.session.updatedAt)
    .map(({ session, end }) => {
      let top = end.top + Math.max(0, end.height - HEIGHT) / 2;
      const isBesideReview = hunkPlaces.some((hunk) => hunk && top < hunk.top + REVIEW_BUTTONS.height && top + HEIGHT > hunk.top);
      const right = isBesideReview ? Math.min(textRight, view.element.clientWidth - REVIEW_BUTTONS.width) : textRight;
      const isTaken = (small: boolean) => taken.some((other) => other.isSmall === small && Math.abs(other.top - top) < HEIGHT);
      // 줄이 길거나 이미 이름표가 있으면, 글자를 덮지 않게 글 칸 바깥에 점만 둔다
      const isSmall = end.left + BESIDE_NOTE > right - WIDTH || isTaken(false);
      if (isSmall) while (isTaken(true)) top += HEIGHT + 2;
      taken.push({ top, isSmall });
      return <Mark key={session.id} session={session} isFront={session.id === front} isSmall={isSmall} style={{ top, left: isSmall && isBesideReview ? right - HEIGHT : right, maxWidth: WIDTH, ...(isDragging && { pointerEvents: 'none' as const }) }} onOpen={() => tabs.open(session.id)} />;
    });
  if (startedAt > 0) telemetry.observe('features.sessions.marks', performance.now() - startedAt, { about: { marks: placed.length } });
  return marks;
}

/** 무엇을 끌고 있는 동안. 이름표 위에 놓아도 그 아래의 글에 들어가야 한다 */
function useDragging(): boolean {
  const [isDragging, setIsDragging] = useState(false);
  useEffect(() => {
    const begin = () => setIsDragging(true);
    const end = () => setIsDragging(false);
    // 창 밖에서 끌어 온 것은 dragend가 없다
    const leave = ({ relatedTarget }: DragEvent) => relatedTarget === null && end();
    const listeners = [['dragenter', begin], ['dragend', end], ['drop', end], ['dragleave', leave]] as const;
    for (const [name, listener] of listeners) window.addEventListener(name, listener as EventListener, true);
    return () => listeners.forEach(([name, listener]) => window.removeEventListener(name, listener as EventListener, true));
  }, []);
  return isDragging;
}

function Mark({ session: { title, status, unread }, isFront, isSmall, style, onOpen }: { session: InlineSession; isFront: boolean; isSmall: boolean; style: CSSProperties; onOpen: () => void }) {
  return (
    <Pressable className="app-session-mark" data-small={isSmall || undefined} aria-pressed={isFront} aria-label={`시킨 일: ${title}`} title={title} style={style} {...{ [KEEP_SELECTION]: '' }} onMouseDown={(event) => event.preventDefault()} onClick={onOpen}>
      <SessionStatusDot status={status} />
      {!isSmall && <span>{title}</span>}
      {unread && <i aria-label="안 읽음" />}
    </Pressable>
  );
}
