import { percentile } from '../core/stats';
import type { Telemetry } from '../core/telemetry';

export interface FrameMonitorOptions {
  /** 집계 보고 주기(ms). 기본 2000ms */
  reportEveryMs?: number;
  /** 버벅임(jank) 판정 프레임 간격(ms). 기본 20ms (60Hz 16.67ms 초과) */
  jankMs?: number;
  /** 심각한 드랍 프레임 기준(ms). 기본 50ms (3프레임 이상 누락) */
  droppedMs?: number;
  /** 메모리·DOM 노드 수 샘플링 주기(ms). 기본 10000ms */
  memoryEveryMs?: number;
}

export interface FrameSnapshot {
  fps: number;
  frameP50Ms: number;
  frameP95Ms: number;
  frameMaxMs: number;
  jankFrames: number;
  droppedFrames: number;
  heapMB: number | null;
  domNodes: number;
  updatedAt: number;
}

export interface FrameMonitorHandle {
  snapshot(): FrameSnapshot;
  stop(): void;
}

interface PerformanceWithMemory extends Performance {
  memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
}

const MB = 1024 * 1024;

/**
 * requestAnimationFrame 델타를 재서 longtask(50ms+)에 안 잡히는 20~49ms 연속 프레임 드랍과
 * FPS 저하, 렌더러 JS 힙·DOM 노드 수를 저부하로 추적한다. 창이 숨겨지면 자동으로 쉰다.
 */
export function observeFrames(
  telemetry: Pick<Telemetry, 'metric'>,
  { reportEveryMs = 2000, jankMs = 20, droppedMs = 50, memoryEveryMs = 10_000 }: FrameMonitorOptions = {},
): FrameMonitorHandle {
  let active = true;
  let rafId = 0;
  let lastFrame = 0;
  let deltas: number[] = [];
  let jank = 0;
  let dropped = 0;

  let latest: FrameSnapshot = {
    fps: 60,
    frameP50Ms: 16.7,
    frameP95Ms: 16.7,
    frameMaxMs: 16.7,
    jankFrames: 0,
    droppedFrames: 0,
    heapMB: null,
    domNodes: 0,
    updatedAt: Date.now(),
  };

  const step = (now: number) => {
    if (!active) return;
    if (lastFrame > 0) {
      const dt = now - lastFrame;
      // 탭 복귀 직후의 수 초 공백은 프레임 드랍이 아니므로 제외한다
      if (dt > 0 && dt < 5000) {
        deltas.push(dt);
        if (dt >= jankMs) jank += 1;
        if (dt >= droppedMs) dropped += 1;
      }
    }
    lastFrame = now;
    rafId = requestAnimationFrame(step);
  };

  const startLoop = () => {
    if (!active || document.hidden || rafId !== 0) return;
    lastFrame = 0;
    rafId = requestAnimationFrame(step);
  };

  const stopLoop = () => {
    if (rafId !== 0) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastFrame = 0;
  };

  const onVisibility = () => {
    if (document.hidden) stopLoop();
    else startLoop();
  };
  document.addEventListener('visibilitychange', onVisibility);
  startLoop();

  const reportTimer = setInterval(() => {
    if (document.hidden || deltas.length === 0) return;
    const totalMs = deltas.reduce((sum, d) => sum + d, 0);
    const fps = totalMs > 0 ? Math.min(240, Math.round((deltas.length * 1000) / totalMs)) : 60;
    const p50 = Number(percentile(deltas, 0.5).toFixed(1));
    const p95 = Number(percentile(deltas, 0.95).toFixed(1));
    const max = Number(Math.max(...deltas).toFixed(1));
    const frameCount = deltas.length;
    const jankCount = jank;
    const droppedCount = dropped;

    deltas = [];
    jank = 0;
    dropped = 0;

    latest = { ...latest, fps, frameP50Ms: p50, frameP95Ms: p95, frameMaxMs: max, jankFrames: jankCount, droppedFrames: droppedCount, updatedAt: Date.now() };

    telemetry.metric('render.fps', fps, 'fps', { frames: frameCount, jank: jankCount, dropped: droppedCount });
    telemetry.metric('render.frame_p50', p50, 'ms', { frames: frameCount });
    telemetry.metric('render.frame_p95', p95, 'ms', { frames: frameCount });
    telemetry.metric('render.frame_max', max, 'ms', { frames: frameCount });
    if (jankCount > 0) telemetry.metric('render.jank_frames', jankCount, 'count', { threshold_ms: jankMs });
    if (droppedCount > 0) telemetry.metric('render.dropped_frames', droppedCount, 'count', { threshold_ms: droppedMs });
  }, reportEveryMs);

  const sampleMemory = () => {
    if (document.hidden) return;
    const mem = (performance as PerformanceWithMemory).memory;
    const heapMB = mem ? Number((mem.usedJSHeapSize / MB).toFixed(1)) : null;
    const domNodes = document.getElementsByTagName('*').length;
    latest = { ...latest, heapMB, domNodes, updatedAt: Date.now() };
    if (heapMB !== null && mem) {
      telemetry.metric('render.heap_mb', heapMB, 'MB', { limit_mb: Number((mem.jsHeapSizeLimit / MB).toFixed(0)) });
    }
    telemetry.metric('render.dom_nodes', domNodes, 'count');
  };
  const memoryTimer = setInterval(sampleMemory, memoryEveryMs);
  sampleMemory();

  return {
    snapshot: () => latest,
    stop() {
      active = false;
      stopLoop();
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(reportTimer);
      clearInterval(memoryTimer);
    },
  };
}
