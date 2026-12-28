import type { ScreenMark } from 'contracts';
import { useEffect, useMemo } from 'react';
import { setHighlight } from '../../../../base/browser/highlights';
import { useObservable } from '../../../../base/browser/useObservable';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { ScrollMap } from '../../../../editor/browser/scrollMap';
import { useAnchorPlaces, type AnchorPlace } from '../../../../editor/browser/useAnchorRanges';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IScreenMarksService } from '../common/screenMarks';
import { ScreenMarkBar } from './screenMarkBar';

/** 글자에 색을 얹는 모양. 나머지는 네모로 그린다 */
const INLINE = new Set<ScreenMark['shape']>(['highlight', 'underline', 'strike', 'dim']);

function usePlaced({ model, view }: DocumentLayerProps): { mark: ScreenMark; place: AnchorPlace }[] {
  const marks = useObservable(useService(IScreenMarksService).of(model.uri, null));
  const anchors = useMemo(() => marks.map((mark) => mark.target.anchor), [marks]);
  const places = useAnchorPlaces(view, anchors);
  return marks.flatMap((mark, index) => (places[index] ? [{ mark, place: places[index] }] : []));
}

export const DocumentScreenMarkBar = ({ model }: DocumentLayerProps) => <ScreenMarkBar uri={model.uri} sourceId={null} />;

/** 에이전트가 짚은 자리를 글 위에 그린다 */
export function ScreenMarkLayer(props: DocumentLayerProps) {
  const { view } = props;
  const service = useService(IScreenMarksService);
  const excluded = useObservable(service.excluded);
  const active = useObservable(service.active);
  const placed = usePlaced(props);

  useEffect(() => {
    const byName = new Map<string, Range[]>();
    const add = (name: string, range: Range) => byName.set(name, [...(byName.get(name) ?? []), range]);
    for (const { mark, place } of placed) {
      if (excluded.has(mark.markId)) add('app-screen-dim-muted', place.range);
      else if (INLINE.has(mark.shape)) add(`app-screen-${mark.shape}-${mark.tone}`, place.range);
      if (mark.markId === active) add('app-screen-active', place.range);
    }
    const highlights = [...byName].map(([name, ranges]) => setHighlight(name, view, ranges));
    return () => highlights.forEach((highlight) => highlight.dispose());
  });

  // 표시를 누르면 자세한 것이 위의 막대에 나온다. 글을 고르거나 고치는 것은 막지 않는다
  useEffect(() => {
    const onClick = ({ clientX, clientY }: MouseEvent) => {
      const hit = placed.find(({ place }) => [...place.range.getClientRects()].some((box) => box.left <= clientX && clientX <= box.right && box.top <= clientY && clientY <= box.bottom));
      if (hit) service.setActive(hit.mark.markId);
    };
    view.element.addEventListener('click', onClick);
    return () => view.element.removeEventListener('click', onClick);
  }, [placed, view, service]);

  const byId = new Map(placed.map((each) => [each.mark.markId, each.place]));
  const lines = placed.flatMap(({ mark, place }) => mark.linkTo.flatMap((id) => (byId.has(id) ? [{ key: `${mark.markId}>${id}`, tone: mark.tone, from: place, to: byId.get(id)! }] : [])));
  return (
    <>
      {placed.map(({ mark, place }) =>
        INLINE.has(mark.shape) && !(mark.markId === active) ? null : (
          <div
            key={mark.markId}
            className="app-screen-box"
            data-shape={INLINE.has(mark.shape) ? 'label' : mark.shape}
            data-tone={mark.tone}
            data-excluded={excluded.has(mark.markId) || undefined}
            style={{ top: place.top - 2, left: place.left - 3, width: place.right - place.left + 6, height: place.bottom - place.top + 4 }}
          >
            <span>{mark.label}</span>
          </div>
        ),
      )}
      {lines.length > 0 && (
        <svg className="app-screen-lines" aria-hidden="true">
          {lines.map(({ key, tone, from, to }) => <path key={key} data-tone={tone} d={`M ${from.left} ${(from.top + from.bottom) / 2} C ${from.left - 40} ${(from.top + from.bottom) / 2}, ${to.left - 40} ${(to.top + to.bottom) / 2}, ${to.left} ${(to.top + to.bottom) / 2}`} />)}
        </svg>
      )}
    </>
  );
}

export function ScreenMarkMap(props: DocumentLayerProps) {
  const service = useService(IScreenMarksService);
  const marks = usePlaced(props).map(({ mark, place }) => ({ id: mark.markId, position: place.position, tone: mark.tone, label: mark.label, onOpen: () => { props.view.show(place.range); service.setActive(mark.markId); } }));
  return <ScrollMap label="에이전트가 짚은 자리" marks={marks} />;
}
