import { onCLS, onFCP, onINP, onLCP, type Metric } from 'web-vitals';
import type { Telemetry } from '../core/telemetry';

export interface BrowserOptions {
  /** 이보다 오래 화면을 붙잡은 일을 남긴다. 기본 50 */
  longTaskMs?: number;
}

interface LongScript {
  sourceFunctionName?: string;
  sourceURL?: string;
  sourceCharPosition?: number;
  invoker?: string;
  invokerType?: string;
  duration: number;
}

interface LongFrame extends PerformanceEntry {
  blockingDuration?: number;
  renderStart?: number;
  styleAndLayoutStart?: number;
  scripts?: LongScript[];
}

/**
 * 화면의 반응을 지켜본다. 화면을 붙잡은 일, 누른 뒤 반응까지의 시간, 받는 곳이 없는 오류를 남긴다.
 * 돌려준 함수로 그친다
 */
export function observeBrowser(telemetry: Pick<Telemetry, 'metric' | 'log' | 'flush'>, { longTaskMs = 50 }: BrowserOptions = {}): () => void {
  const stop = new AbortController();
  const { signal } = stop;

  // web-vitals에는 그만 듣는 방법이 없다
  const vital = ({ name, value, rating }: Metric) => {
    if (!signal.aborted) telemetry.metric(`web.${name}`, value, name === 'CLS' ? '' : 'ms', { rating });
  };
  onFCP(vital);
  onLCP(vital);
  onCLS(vital);
  onINP(vital, { reportAllChanges: true });

  const stopLongTasks = watchLongTasks(longTaskMs, (entry) => {
    const scripts = entry.scripts ? [...entry.scripts].sort((a, b) => b.duration - a.duration) : [];
    const slowest = scripts[0];
    const jsMs = scripts.reduce((sum, s) => sum + s.duration, 0);
    const frameEnd = entry.startTime + entry.duration;
    const layoutStyleMs =
      entry.styleAndLayoutStart && entry.styleAndLayoutStart > 0
        ? Math.max(0, frameEnd - entry.styleAndLayoutStart)
        : entry.renderStart && entry.renderStart > 0
          ? Math.max(0, frameEnd - entry.renderStart)
          : undefined;
    const topScripts = scripts.slice(0, 3).map((s) => {
      const fn = s.sourceFunctionName || s.invoker || 'anonymous';
      const file = s.sourceURL?.split(/[\\/]/).at(-1) || '';
      return `${fn}${file ? `@${file}` : ''}(${Math.round(s.duration)}ms)`;
    });
    telemetry.metric('web.long_task', entry.duration, 'ms', {
      blocked_ms: entry.blockingDuration,
      js_ms: scripts.length > 0 ? Math.round(jsMs) : undefined,
      layout_style_ms: layoutStyleMs !== undefined ? Math.round(layoutStyleMs) : undefined,
      script: slowest?.sourceFunctionName || slowest?.invoker || undefined,
      invoker: slowest?.invoker || undefined,
      file: slowest?.sourceURL?.split(/[\\/]/).at(-1) || undefined,
      scripts_count: scripts.length || undefined,
      top_scripts: topScripts.length > 0 ? topScripts : undefined,
    });
  });

  window.addEventListener('error', (event) => telemetry.log.error('받는 곳이 없는 오류', event.error ?? event.message), { signal });
  window.addEventListener('unhandledrejection', (event) => telemetry.log.error('받는 곳이 없는 실패', event.reason), { signal });
  // 창이 숨으면 곧 닫힐 수 있다
  document.addEventListener('visibilitychange', () => document.hidden && void telemetry.flush(), { signal });

  return () => {
    stop.abort();
    stopLongTasks();
  };
}

/** 어느 코드였는지 알려 주는 쪽을 기다리는 시간 */
const PAIR_MS = 500;

/**
 * long-animation-frame은 어느 코드였는지 알려 주지만 화면이 처음 뜬 직후의 것을 빠뜨린다. longtask는 빠뜨리지 않는다.
 * 둘 다 듣고, 같은 때의 것이면 자세한 쪽 하나만 넘긴다
 */
function watchLongTasks(atLeastMs: number, report: (entry: LongFrame) => void): () => void {
  const waiting = new Map<PerformanceEntry, ReturnType<typeof setTimeout>>();
  let frames: LongFrame[] = [];
  const overlaps = (a: PerformanceEntry, b: PerformanceEntry) => a.startTime < b.startTime + b.duration && b.startTime < a.startTime + a.duration;
  const settle = (task: PerformanceEntry) => {
    clearTimeout(waiting.get(task));
    waiting.delete(task);
  };
  const onFrame = (frame: LongFrame) => {
    // 오래 걸렸어도 화면을 붙잡지 않았으면 멈칫한 것이 아니다
    if (frame.duration < atLeastMs || !frame.blockingDuration) return;
    frames = [...frames.slice(-20), frame];
    for (const task of waiting.keys()) if (overlaps(task, frame)) settle(task);
    report(frame);
  };
  const onTask = (task: PerformanceEntry) => {
    if (task.duration < atLeastMs || frames.some((frame) => overlaps(task, frame))) return;
    waiting.set(task, setTimeout(() => (settle(task), report(task)), PAIR_MS));
  };
  const observers = ([['long-animation-frame', onFrame], ['longtask', onTask]] as const)
    .filter(([type]) => PerformanceObserver.supportedEntryTypes.includes(type))
    .map(([type, listen]) => {
      const observer = new PerformanceObserver((list) => list.getEntries().forEach(listen));
      observer.observe({ type, buffered: true });
      return observer;
    });
  return () => {
    observers.forEach((observer) => observer.disconnect());
    for (const task of [...waiting.keys()]) (settle(task), report(task));
  };
}

/** 지금까지 바꾼 것이 화면에 그려질 때까지 기다린다. 「글이 보일 때까지」를 잴 때 쓴다. 창이 숨어 그리지 않으면 기다리지 않는다 */
export function untilPainted(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, document.hidden ? 0 : 1000);
    requestAnimationFrame(() => {
      // 그리기 직전이다. 다음 차례가 오면 그린 뒤다
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        clearTimeout(timer);
        channel.port1.close();
        resolve();
      };
      channel.port2.postMessage(null);
    });
  });
}
