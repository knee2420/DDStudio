import { useEffect, useMemo } from 'react';
import type { MarkLabel } from 'contracts';
import { setHighlight } from '../../../../base/browser/highlights';
import { useObservable } from '../../../../base/browser/useObservable';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { ScrollMap } from '../../../../editor/browser/scrollMap';
import { useAnchorPlaces } from '../../../../editor/browser/useAnchorRanges';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { MarkLegend } from './markLegend';
import { IMarksService } from './marksService';

const TONES: readonly MarkLabel['tone'][] = ['info', 'success', 'warning', 'danger', 'muted'];

function useMarkPlaces({ model, view }: DocumentLayerProps) {
  const { state, marks } = useObservable(useService(IMarksService).shown({ uri: model.uri, sourceId: null }));
  // 내 글은 계속 바뀐다. 적어 둔 글자 위치 대신 글로 찾는다
  const anchors = useMemo(() => {
    const quotes = new Map(state?.marks.map((mark) => [mark.markId, mark.quote]));
    return marks.map(({ id, anchor }) => (anchor.kind === 'text' ? { kind: 'quote' as const, exact: quotes.get(id) ?? '', prefix: '', suffix: '' } : anchor));
  }, [state, marks]);
  const places = useAnchorPlaces(view, anchors);
  return marks.map((mark, index) => ({ mark, place: places[index] ?? null }));
}

/** 내 문서도 자료로 쓰인다. 그 위의 마킹을 칠한다 */
export function MarkLayer(props: DocumentLayerProps) {
  const placed = useMarkPlaces(props);
  useEffect(() => {
    const highlights = TONES.map((tone) => setHighlight(`app-mark-${tone}`, props.view, placed.flatMap(({ mark, place }) => (mark.tone === tone && place ? [place.range] : []))));
    return () => highlights.forEach((highlight) => highlight.dispose());
  });
  return null;
}
export function MarkScrollMap(props: DocumentLayerProps) {
  const service = useService(IMarksService);
  const marks = useMarkPlaces(props).flatMap(({ mark, place }) => (place ? [{ id: mark.id, position: place.position, tone: mark.tone, label: mark.label, onOpen: () => { props.view.show(place.range); service.setActive(mark.id); } }] : []));
  return <ScrollMap label="마킹한 자리" marks={marks} />;
}
export function DocumentMarkLegend({ model }: DocumentLayerProps) {
  return <MarkLegend target={{ uri: model.uri, sourceId: null }} compact />;
}
