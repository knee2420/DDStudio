import { percentile } from '../core/stats';

/** 60Hz 화면의 간격. 이보다 느린 화면은 없는 것으로 본다. 앱이 내내 느린 것을 느린 화면으로 여기지 않으려는 것이다 */
export const SLOWEST_REFRESH_MS = 1000 / 60;
const FASTEST_REFRESH_MS = 1000 / 360;
const ENOUGH = 20;

export interface FrameStats {
  fps: number;
  p50: number;
  p95: number;
  max: number;
  sum: number;
  /** 제때 그리지 못한 장 */
  late: number;
  /** 그사이 건너뛴 장 */
  missed: number;
}

/** 화면이 가장 빨리 그릴 때의 간격. 120Hz면 8.3 */
export function refreshOf(deltas: readonly number[], before: number): number {
  if (deltas.length < ENOUGH) return before;
  return Math.min(SLOWEST_REFRESH_MS, Math.max(FASTEST_REFRESH_MS, percentile(deltas, 0.1)));
}

export function frameStats(deltas: readonly number[], refreshMs: number): FrameStats {
  const sum = deltas.reduce((total, delta) => total + delta, 0);
  const late = deltas.filter((delta) => delta > refreshMs * 1.5);
  return {
    fps: sum > 0 ? Math.round((deltas.length * 1000) / sum) : 0,
    p50: percentile(deltas, 0.5),
    p95: percentile(deltas, 0.95),
    max: deltas.reduce((most, delta) => Math.max(most, delta), 0),
    sum,
    late: late.length,
    missed: late.reduce((total, delta) => total + Math.round(delta / refreshMs) - 1, 0),
  };
}
