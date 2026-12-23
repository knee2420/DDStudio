import { ProcessHostError } from './errors';
import { createProcessHost } from './processHost';
import type { PoolStatus, ProcessHost, ProcessPool, ProcessPoolOptions, ProcessState, RequestOptions } from './types';

interface Job {
  method: string;
  params: unknown;
  options: RequestOptions & { onStart?: (worker: number) => void };
  resolve: (value: any) => void;
  reject: (error: unknown) => void;
  onAbort: () => void;
}
interface Slot {
  host: ProcessHost;
  busy: boolean;
}

/** 바로 일할 수 있는 순서. 다시 뜨는 중인 것은 마지막에 고른다 */
const READINESS: ProcessState[] = ['running', 'idle', 'stopped', 'failed', 'starting', 'restarting', 'stopping'];

/**
 * 프로세스 여러 개에 일을 나눠 준다. 프로세스는 필요할 때 띄운다.
 * 일하던 프로세스가 죽으면 그 일만 실패한다. 다시 해도 되는 일인지는 맡긴 쪽이 알므로 여기서 다시 하지 않는다.
 */
export function createProcessPool({ size, maxQueue = Infinity, ...hostOptions }: ProcessPoolOptions): ProcessPool {
  if (!Number.isInteger(size) || size < 1) throw new RangeError('size는 1 이상의 정수여야 합니다');
  const queue: Job[] = [];
  const handlers = new Set<(status: PoolStatus) => void>();
  const slots: Slot[] = Array.from({ length: size }, () => ({ host: createProcessHost(hostOptions), busy: false }));
  let stopping: Promise<void> | undefined;

  const status = (): PoolStatus => ({ queued: queue.length, workers: slots.map(({ host, busy }) => ({ ...host.status(), busy })) });
  const changed = () => {
    for (const handler of handlers) handler(status());
  };
  for (const { host } of slots) host.onStatusChange(changed);

  async function work(slot: Slot, job: Job) {
    slot.busy = true;
    job.options.signal?.removeEventListener('abort', job.onAbort);
    changed();
    try {
      await slot.host.start();
      if (!job.options.signal?.aborted) job.options.onStart?.(slots.indexOf(slot));
      job.resolve(await slot.host.request(job.method, job.params, job.options));
    } catch (error) {
      job.reject(error);
    } finally {
      slot.busy = false;
      next();
      changed();
    }
  }

  function next() {
    while (!stopping && queue.length > 0) {
      const free = slots.filter((slot) => !slot.busy).sort((a, b) => READINESS.indexOf(a.host.status().state) - READINESS.indexOf(b.host.status().state))[0];
      if (!free) return;
      void work(free, queue.shift()!);
    }
  }

  return {
    status,
    run(method, params = null, options = {}) {
      return new Promise((resolve, reject) => {
        const cancelled = () => new ProcessHostError('cancelled', `${method}: 시작하기 전에 취소했습니다`);
        if (options.signal?.aborted) return reject(cancelled());
        if (queue.length >= maxQueue && slots.every((slot) => slot.busy)) {
          return reject(new ProcessHostError('queue_full', `기다리는 일이 이미 ${queue.length}개입니다`));
        }
        const job: Job = {
          method,
          params,
          options,
          resolve,
          reject,
          onAbort: () => {
            queue.splice(queue.indexOf(job), 1);
            reject(cancelled());
            changed();
          },
        };
        options.signal?.addEventListener('abort', job.onAbort, { once: true });
        queue.push(job);
        next();
        changed();
      });
    },
    stop() {
      stopping ??= (async () => {
        for (const job of queue.splice(0)) {
          job.options.signal?.removeEventListener('abort', job.onAbort);
          job.reject(new ProcessHostError('cancelled', '모두 멈추어 시작하지 않았습니다'));
        }
        changed();
        await Promise.all(slots.map((slot) => slot.host.stop()));
        stopping = undefined;
        next();
      })();
      return stopping;
    },
    onStatusChange(handler) {
      handlers.add(handler);
      return () => void handlers.delete(handler);
    },
  };
}
