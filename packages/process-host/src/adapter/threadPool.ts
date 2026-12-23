import { Piscina } from 'piscina';
import { ProcessHostError } from '../core/errors';

export interface ThreadPoolOptions {
  /** 일할 함수를 내보내는 JS 파일의 절대 경로 */
  modulePath: string;
  /** 동시에 쓸 스레드 수 */
  size: number;
  /** 기다릴 수 있는 일의 수. 넘으면 queue_full로 거절한다 */
  maxQueue?: number;
  /** 스레드 하나가 쓸 수 있는 메모리. 넘으면 그 일만 실패한다 */
  memoryLimitMb?: number;
}
export interface ThreadPool {
  run<T = unknown>(name: string, params?: unknown, options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<T>;
  status(): { threads: number; queued: number };
  stop(): Promise<void>;
}

/**
 * 짧고 무거운 계산을 스레드에 나눈다. 프로세스보다 가볍지만 앱과 한 프로세스라서,
 * 죽을 수 있는 일이나 믿을 수 없는 코드는 createProcessPool에 맡긴다.
 */
export function createThreadPool({ modulePath, size, maxQueue = Infinity, memoryLimitMb }: ThreadPoolOptions): ThreadPool {
  const pool = new Piscina({
    filename: modulePath,
    minThreads: 0,
    maxThreads: size,
    maxQueue,
    idleTimeout: 5_000,
    resourceLimits: memoryLimitMb ? { maxOldGenerationSizeMb: memoryLimitMb } : undefined,
  });
  return {
    async run<T>(name: string, params: unknown = null, { signal, timeoutMs }: { signal?: AbortSignal; timeoutMs?: number } = {}) {
      const timeout = timeoutMs === undefined ? undefined : AbortSignal.timeout(timeoutMs);
      const signals = [signal, timeout].filter((s) => s !== undefined);
      try {
        return (await pool.run(params, { name, signal: signals.length > 0 ? AbortSignal.any(signals) : undefined })) as T;
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        if (signal?.aborted) throw new ProcessHostError('cancelled', `${name} 계산을 취소했습니다`, { cause });
        if (timeout?.aborted) throw new ProcessHostError('timeout', `${name} 계산이 ${timeoutMs}ms 안에 끝나지 않았습니다`, { cause });
        if (message === 'Task queue is at limit' || message.startsWith('No task queue available')) {
          throw new ProcessHostError('queue_full', '기다리는 계산이 너무 많습니다', { cause });
        }
        throw new ProcessHostError('remote_error', message, { cause });
      }
    },
    status: () => ({ threads: pool.threads.length, queued: pool.queueSize }),
    stop: () => pool.destroy(),
  };
}
