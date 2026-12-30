import type { SeatStatus } from './types';

export interface SeatNeed {
  name: string;
  limit: number;
  /** 하나를 시작한 뒤 다음 것을 시작하기까지 둘 간격 */
  gapMs?: number | (() => number);
}
interface Waiter {
  owner: string;
  needs: SeatNeed[];
  start: () => void;
}

/**
 * 자리 나누기. 필요한 자리가 모두 비었을 때 한꺼번에 잡는다.
 * 일부만 쥔 채 나머지를 기다리지 않으므로 서로 막히지 않고, 한 사이트가 밀려도 다른 사이트의 일은 먼저 간다.
 */
export function createSeats(resources: Record<string, number>) {
  const running = new Map<string, number>();
  const owners = new Map<string, number>();
  const limits = new Map(Object.entries(resources));
  const cooling = new Map<string, { until: number; timer: ReturnType<typeof setTimeout> }>();
  let waiting: Waiter[] = [];

  const add = (map: Map<string, number>, name: string, by: number) => {
    const next = (map.get(name) ?? 0) + by;
    if (next > 0) map.set(name, next);
    else map.delete(name);
  };
  const free = ({ needs }: Waiter) => needs.every(({ name, limit }) => !cooling.has(name) && (running.get(name) ?? 0) < limit);

  function fill() {
    for (;;) {
      // 지금 가장 적게 쓰고 있는 대화가 먼저. 같으면 먼저 온 순서
      let best: Waiter | undefined;
      for (const waiter of waiting) {
        if (best && (owners.get(waiter.owner) ?? 0) >= (owners.get(best.owner) ?? 0)) continue;
        if (free(waiter)) best = waiter;
      }
      if (!best) return;
      waiting = waiting.filter((waiter) => waiter !== best);
      best.start();
    }
  }

  function coolDown(name: string, ms: number) {
    const until = Date.now() + ms;
    const before = cooling.get(name);
    if (before && before.until >= until) return;
    clearTimeout(before?.timer);
    const timer = setTimeout(() => {
      cooling.delete(name);
      fill();
    }, ms);
    cooling.set(name, { until, timer });
  }

  return {
    coolDown,
    /** 자리가 날 때까지 기다린다. 돌려준 함수로 내놓는다 */
    take(owner: string, needs: SeatNeed[], signal: AbortSignal): Promise<() => void> {
      return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(signal.reason);
        const onAbort = () => {
          waiting = waiting.filter((other) => other !== waiter);
          reject(signal.reason);
        };
        const waiter: Waiter = {
          owner,
          needs,
          start() {
            signal.removeEventListener('abort', onAbort);
            for (const { name, gapMs } of needs) {
              add(running, name, 1);
              const gap = typeof gapMs === 'function' ? gapMs() : gapMs;
              if (gap) coolDown(name, gap);
            }
            add(owners, owner, 1);
            let held = true;
            resolve(() => {
              if (!held) return;
              held = false;
              for (const { name } of needs) add(running, name, -1);
              add(owners, owner, -1);
              fill();
            });
          },
        };
        signal.addEventListener('abort', onAbort, { once: true });
        for (const { name, limit } of needs) limits.set(name, limit);
        waiting.push(waiter);
        fill();
      });
    },
    /** 늘 보일 자원과, 지금 쓰이는 묶음 */
    status(always: string[]): SeatStatus[] {
      const queued = new Map<string, number>();
      for (const { needs } of waiting) for (const { name } of needs) add(queued, name, 1);
      return [...new Set([...always, ...running.keys(), ...queued.keys(), ...cooling.keys()])].map((name) => ({
        name,
        limit: limits.get(name) ?? 0,
        running: running.get(name) ?? 0,
        waiting: queued.get(name) ?? 0,
        coolingUntil: cooling.get(name)?.until ?? null,
      }));
    },
    dispose() {
      for (const { timer } of cooling.values()) clearTimeout(timer);
      cooling.clear();
    },
  };
}
