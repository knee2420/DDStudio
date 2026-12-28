import type { RetryOptions } from '../contract/types';
import { DeniedError } from './denied';

/** 정한 시간을 넘겼다 */
export class TimeoutError extends Error {
  override readonly name = 'TimeoutError';
}

export function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw signal.reason;
}

/** 신호가 켜지면 바로 던진다. 하던 일이 늦게 실패해도 새어 나가지 않는다 */
export function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    if (signal.aborted) onAbort();
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/** 시간 제한을 건다. 넘기면 하던 일에도 신호로 알린다 */
export async function withTimeout<T>(name: string, ms: number | undefined, signal: AbortSignal, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  if (ms === undefined) return work(signal);
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(new TimeoutError(`「${name}」이(가) ${ms}ms 안에 끝나지 않았습니다`)), ms);
  const either = AbortSignal.any([signal, timeout.signal]);
  try {
    return await untilAborted(work(either), either);
  } finally {
    clearTimeout(timer);
  }
}

export async function withRetry(retry: RetryOptions | undefined, signal: AbortSignal, work: (attempt: number) => Promise<void>): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work(attempt);
    } catch (error) {
      if (!retry || signal.aborted || error instanceof DeniedError || attempt > retry.times || retry.when?.(error) === false) throw error;
      const { delayMs = 0 } = retry;
      const ms = typeof delayMs === 'function' ? delayMs(attempt) : delayMs;
      let timer: ReturnType<typeof setTimeout> | undefined;
      await untilAborted(new Promise<void>((resolve) => (timer = setTimeout(resolve, ms))), signal).finally(() => clearTimeout(timer));
    }
  }
}
