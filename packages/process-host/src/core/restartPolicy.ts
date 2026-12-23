import type { RestartPolicy } from './types';

export const DEFAULT_RESTART: RestartPolicy = { maxRestarts: 3, windowMs: 60_000, baseDelayMs: 200, maxDelayMs: 5_000 };

/** 죽은 시각들을 보고 다음 재시작까지 기다릴 시간을 정한다. null이면 더 시도하지 않는다. */
export function nextRestartDelay(crashTimes: readonly number[], now: number, policy: RestartPolicy): number | null {
  const recent = crashTimes.filter((time) => now - time < policy.windowMs).length;
  if (recent > policy.maxRestarts) return null;
  return Math.min(policy.baseDelayMs * 2 ** Math.max(0, recent - 1), policy.maxDelayMs);
}
