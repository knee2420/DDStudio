import type { Anchor } from 'contracts';
import { useEffect, useState } from 'react';
import { getActiveTelemetry } from '../../platform/telemetry/common/telemetry';
import type { DocumentViewHandle } from './documentViewHandle';

export interface AnchorPlace {
  range: Range;
  /** 스크롤되는 글 안에서의 자리 */
  top: number;
  left: number;
  bottom: number;
  right: number;
  /** 글 전체에서 어디쯤인지. 0부터 1 */
  position: number;
}

/** 자리마다 지금 그려진 곳. 글이나 창의 크기가 바뀌면 다시 잰다 */
export function useAnchorPlaces(view: DocumentViewHandle, anchors: readonly (Anchor | null)[]): readonly (AnchorPlace | null)[] {
  const [places, setPlaces] = useState<readonly (AnchorPlace | null)[]>([]);
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const telemetry = getActiveTelemetry();
      const startedAt = telemetry?.enabled ? performance.now() : 0;
      const known = anchors.filter((anchor) => anchor !== null);
      const ranges = view.rangesOf(known)[Symbol.iterator]();
      const own = view.element.getBoundingClientRect();
      const { scrollTop, scrollLeft } = view.element;
      const next = anchors.map((anchor) => {
        const range = anchor && (ranges.next().value ?? null);
        if (!range) return null;
        const box = range.getBoundingClientRect();
        return { range, top: box.top - own.top + scrollTop, bottom: box.bottom - own.top + scrollTop, left: box.left - own.left + scrollLeft, right: box.right - own.left + scrollLeft, position: view.positionOf(range) };
      });
      if (telemetry?.enabled && known.length > 0) {
        telemetry.recordBurst('render.anchor_measure_ms', performance.now() - startedAt, { anchors: known.length });
      }
      setPlaces(next);
    };
    // 한 번에 여러 번 바뀌어도 그릴 때 한 번만 잰다
    const schedule = () => void (frame ||= requestAnimationFrame(measure));
    schedule();
    const layout = view.onDidLayout(schedule);
    return () => {
      cancelAnimationFrame(frame);
      layout.dispose();
    };
  }, [view, anchors]);
  return places;
}
