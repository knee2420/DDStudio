import { Button } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Toolbar } from 'design-kit/core/layout/toolbar';
import { Maximize, Minus, Plus } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { ViewProps } from '../../contract/types';
import { MarkerLayer } from '../../parts/MarkerLayer';
import { useMessages } from '../../parts/messages';
import '../../parts/parts.css';

const STEP = 1.25;
const limit = (zoom: number) => Math.min(16, Math.max(0.05, zoom));

export default function ImageView({ source, markers, target, activeMarker, onMarkerClick, onPageChange, onError }: ViewProps) {
  const m = useMessages();
  const [url, setUrl] = useState<string>();
  const [size, setSize] = useState<{ width: number; height: number }>();
  /** null이면 화면에 맞춘다 */
  const [zoom, setZoom] = useState<number | null>(null);
  const [fit, setFit] = useState(1);
  const area = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  /** 확대한 뒤에도 같은 곳에 있어야 할 점: 그림 안의 비율과 화면 자리 */
  const anchor = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const scale = zoom ?? fit;

  useEffect(() => {
    const type = source.mime ?? (/\.svg$/i.test(source.name) ? 'image/svg+xml' : '');
    const next = URL.createObjectURL(new Blob([source.bytes as Uint8Array<ArrayBuffer>], { type }));
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [source]);
  useEffect(() => {
    const box = area.current;
    if (!box || !size) return;
    const observer = new ResizeObserver(() => setFit(Math.min(1, box.offsetWidth / size.width, box.offsetHeight / size.height)));
    observer.observe(box);
    return () => observer.disconnect();
  }, [size]);
  useLayoutEffect(() => {
    const at = anchor.current;
    anchor.current = null;
    if (!at) return;
    const now = frame.current!.getBoundingClientRect();
    area.current!.scrollLeft += now.left + at.x * now.width - at.left;
    area.current!.scrollTop += now.top + at.y * now.height - at.top;
  }, [scale]);
  useEffect(() => {
    if (!target?.region || !frame.current) return;
    const { x, y, width, height } = target.region;
    const now = frame.current.getBoundingClientRect();
    const box = area.current!.getBoundingClientRect();
    area.current!.scrollBy({ left: now.left + (x + width / 2) * now.width - (box.left + box.width / 2), top: now.top + (y + height / 2) * now.height - (box.top + box.height / 2) });
  }, [target]);

  const zoomBy = (factor: number, point?: { clientX: number; clientY: number }) => {
    const box = area.current!.getBoundingClientRect();
    const [left, top] = [point?.clientX ?? box.left + box.width / 2, point?.clientY ?? box.top + box.height / 2];
    const now = frame.current!.getBoundingClientRect();
    anchor.current = { x: (left - now.left) / now.width, y: (top - now.top) / now.height, left, top };
    setZoom(limit(scale * factor));
  };
  const zoomRef = useRef(zoomBy);
  zoomRef.current = zoomBy;
  useEffect(() => {
    const box = area.current;
    // React의 onWheel은 페이지 확대를 막지 못한다
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoomRef.current(event.deltaY < 0 ? STEP : 1 / STEP, event);
    };
    box?.addEventListener('wheel', onWheel, { passive: false });
    return () => box?.removeEventListener('wheel', onWheel);
  }, []);
  const pan = (event: PointerEvent) => {
    if (!drag.current) return;
    area.current!.scrollLeft -= event.clientX - drag.current.x;
    area.current!.scrollTop -= event.clientY - drag.current.y;
    drag.current = { x: event.clientX, y: event.clientY };
  };

  return (
    <div className="renderer-pdf">
      <Toolbar variant="bar" className="renderer-toolbar" aria-label={m.toolbar}>
        <Toolbar.Item render={<Button size="sm" variant="ghost" aria-label={m.zoomOut} title={m.zoomOut} onClick={() => zoomBy(1 / STEP)} />}><Minus size={16} /></Toolbar.Item>
        <Toolbar.Item render={<Button size="sm" variant="ghost" aria-label={m.zoomIn} title={m.zoomIn} onClick={() => zoomBy(STEP)} />}><Plus size={16} /></Toolbar.Item>
        <Toolbar.Item render={<Button size="sm" variant="ghost" aria-label={m.fitImage} title={m.fitImage} onClick={() => setZoom(null)} />}><Maximize size={16} /></Toolbar.Item>
        <span>{Math.round(scale * 100)}%</span>
      </Toolbar>
      <div
        ref={area}
        className="renderer-image"
        onPointerDown={(event) => {
          if (event.button !== 0 || (event.target as Element).closest('button')) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={pan}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <div ref={frame} className="renderer-image-frame" style={size && { width: size.width * scale, height: size.height * scale }}>
          {url && (
            <img
              src={url}
              alt={source.name}
              draggable={false}
              onLoad={(event) => {
                setSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight });
                onPageChange?.(1, 1);
              }}
              onError={() => onError(source.name)}
            />
          )}
          <MarkerLayer press={Pressable} markers={markers} active={activeMarker} onClick={onMarkerClick} />
        </div>
      </div>
    </div>
  );
}
