import type { Anchor } from 'contracts';
import { useEffect, useState } from 'react';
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

/** 자리가 끝나는 문단의 마지막 줄 끝. 표시를 글자 위에 덮지 않으려고 자리가 줄 가운데여도 여기에 둔다 */
export function lineEndOf(view: DocumentViewHandle, { range, top, right }: AnchorPlace): { top: number; left: number; height: number } {
  const end = range.endContainer;
  const block = (end instanceof Element ? end : end.parentElement)?.closest('.bn-block-content, [data-row-text]');
  const line = document.createRange();
  line.selectNodeContents(block ?? end);
  const last = [...line.getClientRects()].findLast(({ width }) => width > 0);
  if (!last) return { top, left: right, height: 0 };
  const own = view.element.getBoundingClientRect();
  return { top: last.top - own.top + view.element.scrollTop, left: last.right - own.left + view.element.scrollLeft, height: last.height };
}

/** 자리마다 지금 그려진 곳. 글이나 창의 크기가 바뀌면 다시 잰다 */
export function useAnchorPlaces(view: DocumentViewHandle, anchors: readonly (Anchor | null)[]): readonly (AnchorPlace | null)[] {
  const [places, setPlaces] = useState<readonly (AnchorPlace | null)[]>([]);
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const startedAt = performance.now();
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
      if (known.length > 0) view.telemetry?.observe('render.anchor_measure_ms', performance.now() - startedAt, { about: { anchors: known.length } });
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
