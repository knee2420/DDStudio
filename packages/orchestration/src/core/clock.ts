/** setTimeout이 받는 가장 긴 시간 */
const LONGEST = 2 ** 31 - 1;

/** 켜 둔 동안만 세는 시계. 다 쓰면 한 번 알린다 */
export function createClock(limitMs: number | undefined, usedMs: number, onEnd: () => void) {
  let since: number | null = null;
  let used = usedMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const total = () => used + (since === null ? 0 : Math.max(0, Date.now() - since));
  const arm = () => {
    if (limitMs === undefined) return;
    timer = setTimeout(() => (total() >= limitMs ? onEnd() : arm()), Math.min(LONGEST, Math.max(0, limitMs - total())));
  };
  return {
    total,
    run() {
      if (since !== null) return;
      since = Date.now();
      arm();
    },
    pause() {
      used = total();
      since = null;
      clearTimeout(timer);
    },
  };
}
export type Clock = ReturnType<typeof createClock>;
