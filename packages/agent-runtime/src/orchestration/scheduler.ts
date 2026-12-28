import type { TaskLifecycleState, TaskLimits } from '../contract/task';
import { validateSubagentLimits, type WorkerExecutor } from './workerPort';

export interface ScheduledTaskSnapshot {
  id: string;
  name: string;
  profileId: string;
  parentId: string | null;
  workerId: string | null;
  state: TaskLifecycleState;
  startedAt?: number;
  finishedAt?: number;
  error?: string;
}

export interface SubagentSchedulerOptions {
  maxConcurrency?: number;
  parentLimits?: TaskLimits;
  executor?: WorkerExecutor;
  onUpdate?: (tasks: readonly ScheduledTaskSnapshot[]) => void;
}

/** 최대 동시 실행 상한(기본 5명)과 한도 분할 검증을 지키며 병렬 작업을 스케줄링한다 */
export function createSubagentScheduler(options: SubagentSchedulerOptions = {}) {
  const maxConcurrency = Math.max(1, options.maxConcurrency ?? 5);
  const tasks = new Map<string, ScheduledTaskSnapshot>();
  let runningCount = 0;
  const queue: Array<() => void> = [];

  const emit = () => options.onUpdate?.([...tasks.values()]);

  const acquireSlot = (signal?: AbortSignal): Promise<void> => {
    if (runningCount < maxConcurrency) {
      runningCount += 1;
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      if (signal?.aborted) return reject(new Error('대기 중 취소되었습니다'));
      const wake = () => {
        signal?.removeEventListener('abort', onAbort);
        runningCount += 1;
        resolve();
      };
      const onAbort = () => {
        const idx = queue.indexOf(wake);
        if (idx >= 0) queue.splice(idx, 1);
        reject(new Error('대기 중 취소되었습니다'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      queue.push(wake);
    });
  };

  const releaseSlot = () => {
    runningCount = Math.max(0, runningCount - 1);
    const next = queue.shift();
    if (next) next();
  };

  return {
    snapshots(): ScheduledTaskSnapshot[] {
      return [...tasks.values()];
    },
    async schedule<T>(
      meta: { id: string; name: string; profileId: string; parentId?: string | null; limits?: TaskLimits },
      work: (context: { workerId: string }) => Promise<T>,
      signal?: AbortSignal,
    ): Promise<T> {
      validateSubagentLimits(options.parentLimits, meta.limits);
      const snap: ScheduledTaskSnapshot = {
        id: meta.id,
        name: meta.name,
        profileId: meta.profileId,
        parentId: meta.parentId ?? null,
        workerId: null,
        state: 'queued',
      };
      tasks.set(meta.id, snap);
      emit();

      try {
        await acquireSlot(signal);
        if (signal?.aborted) {
          snap.state = 'cancelled';
          snap.finishedAt = Date.now();
          emit();
          throw new Error('취소되었습니다');
        }
        snap.state = 'running';
        snap.startedAt = Date.now();
        emit();

        const runWork = (workerId: string) => {
          snap.workerId = workerId;
          emit();
          return work({ workerId });
        };

        const result = options.executor
          ? await options.executor.execute(meta.id, runWork, signal)
          : await runWork('main');

        snap.state = signal?.aborted ? 'cancelled' : 'done';
        snap.finishedAt = Date.now();
        emit();
        return result;
      } catch (error) {
        snap.state = signal?.aborted ? 'cancelled' : 'failed';
        snap.error = error instanceof Error ? error.message : String(error);
        snap.finishedAt = Date.now();
        emit();
        throw error;
      } finally {
        if (snap.startedAt !== undefined) releaseSlot();
      }
    },
  };
}
export type SubagentScheduler = ReturnType<typeof createSubagentScheduler>;
