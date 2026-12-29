import type { Telemetry } from '../core/telemetry';
import { createStallTracker, type FrameRange, type Range, type Stall } from './stallTracker';

interface ScriptTiming extends Range {
  sourceFunctionName?: string;
  sourceURL?: string;
  invoker?: string;
  /** 이 코드가 화면의 크기를 묻는 바람에 레이아웃을 다시 셈한 시간. duration 안에 든다 */
  forcedStyleAndLayoutDuration?: number;
}
type FrameEntry = PerformanceEntry & FrameRange & { renderStart?: number; scripts?: readonly ScriptTiming[] };

/** 그림을 그린 뒤에도 frame이 늦게 올 수 있다 */
const LATE_MS = 200;
/** 창이 가려져 그림을 그리지 않을 때 */
const NOT_DRAWING_MS = 3000;

/** 주소와 경로는 떼고 파일 이름만. 주소에는 이 컴퓨터의 폴더가 들어 있다 */
export function fileNameOf(address: string): string {
  return address.split(/[?#]/)[0]!.split(/[\\/]/).at(-1) ?? '';
}
const isAddress = (text: string) => /^[a-z][a-z\d+.-]*:\/\//i.test(text);
const invokerOf = (script: ScriptTiming) => (script.invoker && isAddress(script.invoker) ? fileNameOf(script.invoker) : script.invoker) || undefined;

function describe({ from, entry }: Stall<FrameEntry, PerformanceEntry>): Record<string, unknown> {
  if (from === 'task') return { from };
  const scripts = [...(entry.scripts ?? [])].sort((a, b) => b.duration - a.duration);
  const sum = (of: (script: ScriptTiming) => number) => Math.round(scripts.reduce((total, script) => total + of(script), 0));
  const slowest = scripts[0];
  return {
    from,
    blocked_ms: Math.round(entry.blockingDuration ?? 0),
    // forced는 script 안에 들어 있다. 둘을 더하지 않는다
    script_ms: sum(({ duration }) => duration),
    forced_layout_ms: sum(({ forcedStyleAndLayoutDuration = 0 }) => forcedStyleAndLayoutDuration),
    render_ms: entry.renderStart ? Math.round(entry.startTime + entry.duration - entry.renderStart) : undefined,
    script: slowest && (slowest.sourceFunctionName || invokerOf(slowest)),
    // 일을 시작한 곳이다. 느린 까닭이라는 뜻은 아니다
    invoker: slowest && invokerOf(slowest),
    file: (slowest?.sourceURL && fileNameOf(slowest.sourceURL)) || undefined,
    scripts: scripts.slice(0, 3).map((script) => `${script.sourceFunctionName || invokerOf(script) || '이름 없음'} (${fileNameOf(script.sourceURL ?? '') || '?'}) ${Math.round(script.duration)}ms`),
  };
}

/** 커서가 마지막으로 지난 것. 움직일 때마다 찾지 않고, 멈췄을 때만 이름을 읽는다 */
function watchPointer(attribute: string | undefined) {
  const stop = new AbortController();
  let target: EventTarget | null = null;
  if (attribute) for (const action of ['pointermove', 'pointerdown', 'pointerover']) window.addEventListener(action, (event) => (target = event.target), { capture: true, passive: true, signal: stop.signal });
  return {
    pointed: () => (attribute && target instanceof Element ? (target.closest(`[${attribute}]`)?.getAttribute(attribute) ?? undefined) : undefined),
    stop: () => stop.abort(),
  };
}

/** 화면을 오래 붙잡은 일을 하나씩 남긴다. 때와 길이는 일이 일어난 그대로다. 돌려준 함수로 그친다 */
export function observeStalls(telemetry: Pick<Telemetry, 'metric'>, atLeastMs: number, pointedAttribute?: string): () => void {
  let isStopped = false;
  const pointer = watchPointer(pointedAttribute);
  const tracker = createStallTracker<FrameEntry, PerformanceEntry>(atLeastMs, (stall) => {
    const { startTime, duration } = stall.entry;
    // timeOrigin은 컴퓨터가 잠들면 어긋난다. 지금 시각에서 거꾸로 센다
    telemetry.metric('web.long_task', Math.round(duration), 'ms', { ...describe(stall), pointed: pointer.pointed() }, { at: Date.now() - performance.now() + startTime, durationMs: duration });
  });
  const watch = (type: string, listen: (entry: PerformanceEntry) => void) => {
    if (!PerformanceObserver.supportedEntryTypes.includes(type)) return null;
    const observer = new PerformanceObserver((list) => list.getEntries().forEach(listen));
    observer.observe({ type, buffered: true });
    return observer;
  };
  const frames = watch('long-animation-frame', (entry) => tracker.frame(entry));
  const takeLateFrames = () => frames?.takeRecords().forEach((entry) => tracker.frame(entry));
  // 처음 뜬 직후의 것은 frame에 없고 task에만 있다
  const tasks = watch('longtask', (task) => {
    if (!tracker.task(task)) return;
    void nextDrawing().then(() => setTimeout(() => {
      if (isStopped) return;
      takeLateFrames();
      tracker.settle(task);
    }, LATE_MS));
  });
  return () => {
    isStopped = true;
    takeLateFrames();
    tracker.waiting().forEach((task) => tracker.settle(task));
    frames?.disconnect();
    tasks?.disconnect();
    pointer.stop();
  };
}

/** frame은 그림을 다 그려야 나온다. 시간만 재면 붙잡힌 동안 다 지나가 버린다 */
function nextDrawing(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, NOT_DRAWING_MS);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      clearTimeout(timer);
      resolve();
    }));
  });
}
