import type { Telemetry } from '../core/telemetry';
import { frameStats, refreshOf, SLOWEST_REFRESH_MS } from './frameStats';

export interface FrameOptions {
  /** 이만큼 그릴 때마다 남긴다. 기본 2000 */
  reportEveryMs?: number;
  /** 손을 멈추고 이만큼 지나면 재지 않는다. 기본 1000 */
  idleMs?: number;
  /** 메모리와 요소의 개수를 세는 간격. 쓰는 동안에만 센다. 기본 30초 */
  memoryEveryMs?: number;
}

const MB = 1024 * 1024;
const ACTIONS = ['pointerdown', 'pointermove', 'wheel', 'keydown', 'scroll'] as const;
const short = (value: number) => Number(value.toFixed(1));

/**
 * 사람이 쓰는 동안만 그리는 간격을 잰다. 재려면 매번 그리게 해야 하므로, 가만히 있을 때는 아무것도 하지 않는다.
 * 아무것도 안 한 시간이 섞이지 않아 값도 「쓸 때 부드러운지」만 말한다. 돌려준 함수로 그친다
 */
export function observeFrames(telemetry: Pick<Telemetry, 'metric'>, { reportEveryMs = 2000, idleMs = 1000, memoryEveryMs = 30_000 }: FrameOptions = {}): () => void {
  const stop = new AbortController();
  let [frame, last, activeUntil, countedAt] = [0, 0, 0, -Infinity];
  let refreshMs = SLOWEST_REFRESH_MS;
  let deltas: number[] = [];

  const report = () => {
    if (deltas.length === 0) return;
    refreshMs = refreshOf(deltas, refreshMs);
    const { fps, p50, p95, max, sum, late, missed } = frameStats(deltas, refreshMs);
    const place = { at: Date.now() - sum, durationMs: sum };
    telemetry.metric('render.fps', fps, 'fps', { refresh_ms: short(refreshMs), late, missed }, place);
    telemetry.metric('render.frame_ms', short(p95), 'ms', {}, { ...place, window: { count: deltas.length, sum: short(sum), p50: short(p50), p95: short(p95), max: short(max) } });
    deltas = [];
  };
  const countMemory = () => {
    const { memory } = performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } };
    if (memory) telemetry.metric('render.heap_mb', short(memory.usedJSHeapSize / MB), 'MB', { limit_mb: Math.round(memory.jsHeapSizeLimit / MB) });
    telemetry.metric('render.dom_nodes', document.getElementsByTagName('*').length, 'count');
  };
  const rest = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    report();
  };
  const step = (now: number) => {
    // 오래 멈춘 것도 그대로 센다. 가장 나쁜 때를 빠뜨리지 않는다
    if (now > last) deltas.push(now - last);
    last = now;
    if (now > activeUntil) return rest();
    if (deltas.length > 0 && deltas.reduce((total, delta) => total + delta, 0) >= reportEveryMs) report();
    frame = requestAnimationFrame(step);
  };
  const wake = () => {
    const now = performance.now();
    activeUntil = now + idleMs;
    if (frame !== 0 || document.hidden) return;
    // 첫 간격은 그림과 그림 사이가 아니다. 둘째부터 센다. 그 앞의 멈춤은 web.long_task에 있다
    frame = requestAnimationFrame((first) => {
      last = first;
      frame = requestAnimationFrame(step);
    });
    if (now - countedAt < memoryEveryMs) return;
    countedAt = now;
    requestIdleCallback(() => !stop.signal.aborted && countMemory());
  };
  for (const action of ACTIONS) window.addEventListener(action, wake, { capture: true, passive: true, signal: stop.signal });
  // 숨은 동안은 그리지 않는다. 그 시간을 멈춤으로 세지 않는다
  document.addEventListener('visibilitychange', () => document.hidden && frame !== 0 && rest(), { signal: stop.signal });
  return () => {
    stop.abort();
    if (frame !== 0) rest();
  };
}
