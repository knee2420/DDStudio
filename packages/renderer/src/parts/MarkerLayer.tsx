import type { RenderMarker } from '../contract/types';
import { useMessages } from './messages';
import './parts.css';

const percent = (value: number) => `${value * 100}%`;

/** 쪽 위에 겹쳐 놓는다. 부모가 쪽과 같은 크기여야 한다. 원본 파일은 바꾸지 않는다. */
export function MarkerLayer({ markers, onClick }: { markers: readonly RenderMarker[]; onClick?: (marker: RenderMarker) => void }) {
  const m = useMessages();
  return markers.map((marker) => (
    <button
      key={marker.id}
      type="button"
      className="renderer-marker"
      data-kind={marker.kind}
      aria-label={marker.label ?? m.marker}
      title={marker.label}
      style={{
        left: percent(marker.region.x),
        top: percent(marker.region.y),
        width: percent(marker.region.width),
        height: percent(marker.region.height),
      }}
      onClick={() => onClick?.(marker)}
    />
  ));
}
