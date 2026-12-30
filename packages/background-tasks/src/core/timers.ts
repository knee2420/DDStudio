/** 도중에 끊을 수 있는 기다림 */
export function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** 멈췄다 이어 가는 시계. 자리를 내놓고 기다린 시간은 세지 않는다 */
export function stopwatch(limitMs: number | undefined, onLimit: () => void) {
  let left = limitMs ?? 0;
  let startedAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    run() {
      if (limitMs === undefined || timer) return;
      startedAt = Date.now();
      timer = setTimeout(onLimit, left);
    },
    pause() {
      if (!timer) return;
      clearTimeout(timer);
      timer = undefined;
      left = Math.max(0, left - (Date.now() - startedAt));
    },
  };
}
