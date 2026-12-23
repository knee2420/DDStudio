import type { Region, RenderMarker } from '../contract/types';

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** 여러 줄의 사각형을 감싸는 영역을 쪽 크기 1 기준으로 바꾼다. 비었으면 null */
export function toRegion(rects: readonly Region[], page: { width: number; height: number }): Region | null {
  if (rects.length === 0 || page.width <= 0 || page.height <= 0) return null;
  const left = clamp(Math.min(...rects.map((r) => r.x)) / page.width);
  const top = clamp(Math.min(...rects.map((r) => r.y)) / page.height);
  const right = clamp(Math.max(...rects.map((r) => r.x + r.width)) / page.width);
  const bottom = clamp(Math.max(...rects.map((r) => r.y + r.height)) / page.height);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function groupByPage(markers: readonly RenderMarker[]): ReadonlyMap<number, readonly RenderMarker[]> {
  return Map.groupBy(markers, (marker) => marker.page);
}
