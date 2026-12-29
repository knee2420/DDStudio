export interface Range {
  startTime: number;
  duration: number;
}
/** 그림 한 장을 그리는 데 든 일. 어느 코드였는지 알려 준다 */
export interface FrameRange extends Range {
  /** 화면을 붙잡은 시간. 없거나 0이면 오래 걸렸어도 멈칫한 것이 아니다 */
  blockingDuration?: number;
}
export type Stall<F, T> = { from: 'frame'; entry: F } | { from: 'task'; entry: T };

const REMEMBER = 300;
const overlaps = (a: Range, b: Range) => a.startTime < b.startTime + b.duration && b.startTime < a.startTime + a.duration;

/**
 * 브라우저는 같은 멈춤을 두 가지(frame, task)로, 차례를 지키지 않고 알려 준다.
 * 어떤 차례로 와도 시간이 겹치는 둘을 함께 세지 않는다. 자세한 frame이 먼저다
 */
export function createStallTracker<F extends FrameRange, T extends Range>(atLeastMs: number, report: (stall: Stall<F, T>) => void) {
  let frames: F[] = [];
  let reported: T[] = [];
  const waiting = new Set<T>();
  return {
    frame(entry: F): void {
      frames = [...frames.slice(1 - REMEMBER), entry];
      for (const task of waiting) if (overlaps(task, entry)) waiting.delete(task);
      if (entry.duration < atLeastMs || !entry.blockingDuration || reported.some((task) => overlaps(task, entry))) return;
      report({ from: 'frame', entry });
    },
    /** 곧 frame이 올 수 있으면 true. 기다렸다가 `settle`을 부른다 */
    task(entry: T): boolean {
      if (entry.duration < atLeastMs || frames.some((frame) => overlaps(entry, frame))) return false;
      waiting.add(entry);
      return true;
    },
    /** 더 기다려도 frame이 오지 않는다 */
    settle(entry: T): void {
      if (!waiting.delete(entry)) return;
      reported = [...reported.slice(1 - REMEMBER), entry];
      report({ from: 'task', entry });
    },
    waiting: (): T[] => [...waiting],
  };
}
