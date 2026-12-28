import type { Hunk } from 'contracts';
import { useEffect, useMemo } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { setHighlight } from '../../../../base/browser/highlights';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { ScrollMap } from '../../../../editor/browser/scrollMap';
import { useAnchorPlaces } from '../../../../editor/browser/useAnchorRanges';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IReviewService, KeepEdits, RevertEdits } from '../common/review';

const NONE: readonly Hunk[] = [];
function useHunkPlaces({ model, view }: DocumentLayerProps) {
  const hunks = useObservable(useService(IReviewService).reviewOf(model.uri))?.hunks ?? NONE;
  const anchors = useMemo(() => hunks.map((hunk) => hunk.target.anchor), [hunks]);
  const places = useAnchorPlaces(view, anchors);
  // 자리는 다음에 그릴 때 재므로, 그사이 개수가 다를 수 있다
  return hunks.map((hunk, index) => ({ hunk, place: places[index] ?? null }));
}
const summary = ({ before, after }: Hunk) => (before === '' ? `더함: ${after}` : after === '' ? `지움: ${before}` : `${before} → ${after}`).slice(0, 200);

/** 고친 곳의 바탕을 칠하고, 옆에 승인·거절을 붙인다. 지운 글은 그 자리에 줄을 그어 보인다 */
export function HunkLayer(props: DocumentLayerProps) {
  const { model, view } = props;
  const reviews = useService(IReviewService);
  const commands = useService(ICommandService);
  const active = useObservable(reviews.active);
  const placed = useHunkPlaces(props).flatMap(({ hunk, place }) => (place ? [{ hunk, place }] : []));

  const isActive = (hunk: Hunk) => active?.uri === model.uri && active.hunkId === hunk.hunkId;
  useEffect(() => {
    const changed = setHighlight('app-changed', view, placed.filter(({ hunk }) => hunk.after !== '' && hunk.as === 'edit').map(({ place }) => place.range));
    const current = setHighlight('app-changed-active', view, placed.filter(({ hunk }) => isActive(hunk)).map(({ place }) => place.range));
    return () => {
      changed.dispose();
      current.dispose();
    };
  });
  return placed.map(({ hunk, place }) => (
    <div key={hunk.hunkId} className="app-hunk" data-active={isActive(hunk) || undefined} style={{ top: place.top }} onMouseDown={(event) => event.preventDefault()}>
      <span className="app-hunk-buttons" role="group" aria-label={summary(hunk)}>
        <button type="button" data-tone="success" aria-label="승인" title={`승인 · ${hunk.reason}`} onClick={() => commands.run(KeepEdits, { uri: model.uri, hunkIds: [hunk.hunkId] })}>✓</button>
        <button type="button" data-tone="danger" aria-label="거절" title="거절" onClick={() => commands.run(RevertEdits, { uri: model.uri, hunkIds: [hunk.hunkId] })}>✕</button>
      </span>
      {(isActive(hunk) || hunk.after === '' || hunk.as === 'suggestion') && (
        <div className="app-hunk-before">
          {hunk.before !== '' && <del>{hunk.before}</del>}
          {hunk.as === 'suggestion' && <ins>{hunk.after}</ins>}
          {hunk.reason !== '' && <small>{hunk.reason}</small>}
        </div>
      )}
    </div>
  ));
}

export function HunkScrollMap(props: DocumentLayerProps) {
  const reviews = useService(IReviewService);
  const marks = useHunkPlaces(props).flatMap(({ hunk, place }) =>
    place
      ? [{ id: hunk.hunkId, position: place.position, tone: hunk.after === '' ? ('danger' as const) : ('success' as const), label: summary(hunk), onOpen: () => { props.view.show(place.range); reviews.setActive({ uri: props.model.uri, hunkId: hunk.hunkId }); } }]
      : [],
  );
  return <ScrollMap label="고친 곳의 자리" marks={marks} />;
}
