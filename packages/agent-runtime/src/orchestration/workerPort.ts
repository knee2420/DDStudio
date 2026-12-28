import type { TaskLimits } from '../contract/task';

export interface WorkerSlotInfo {
  workerId: string;
  busy: boolean;
  currentTaskId: string | null;
  completedCount: number;
}

/**
 * 프로세스/워커 격리 실행 포트.
 * 앱(apps/desktop)에서는 `packages/process-host`의 `createProcessPool`을 이 포트에 어댑터로 꽂아 쓴다.
 */
export interface WorkerExecutor {
  readonly kind: 'in-process' | 'pool';
  readonly size: number;
  slots(): readonly WorkerSlotInfo[];
  execute<T>(taskId: string, work: (workerId: string) => Promise<T>, signal?: AbortSignal): Promise<T>;
}

/** 기본 인프로세스 실행기 (브라우저·단일 프로세스 테스트용) */
export function createInProcessWorkerExecutor(): WorkerExecutor {
  let completed = 0;
  let current: string | null = null;
  return {
    kind: 'in-process',
    size: 1,
    slots: () => [{ workerId: 'main', busy: current !== null, currentTaskId: current, completedCount: completed }],
    async execute(taskId, work) {
      current = taskId;
      try {
        return await work('main');
      } finally {
        completed += 1;
        if (current === taskId) current = null;
      }
    },
  };
}

/** 다중 워커 슬롯 풀 (동시 실행 슬롯 제어 및 시각화, process-host 풀과 동일한 의미론) */
export function createWorkerPoolExecutor(size = 3): WorkerExecutor {
  const poolSize = Math.max(1, size);
  const pool: WorkerSlotInfo[] = Array.from({ length: poolSize }, (_, i) => ({
    workerId: `worker-${i + 1}`,
    busy: false,
    currentTaskId: null,
    completedCount: 0,
  }));
  const waiters: Array<(slot: WorkerSlotInfo) => void> = [];

  const acquire = (taskId: string, signal?: AbortSignal): Promise<WorkerSlotInfo> => {
    const free = pool.find((slot) => !slot.busy);
    if (free) {
      free.busy = true;
      free.currentTaskId = taskId;
      return Promise.resolve(free);
    }
    return new Promise<WorkerSlotInfo>((resolve, reject) => {
      if (signal?.aborted) return reject(new Error('워커 대기 중 취소되었습니다'));
      const onSlot = (slot: WorkerSlotInfo) => {
        signal?.removeEventListener('abort', onAbort);
        slot.busy = true;
        slot.currentTaskId = taskId;
        resolve(slot);
      };
      const onAbort = () => {
        const idx = waiters.indexOf(onSlot);
        if (idx >= 0) waiters.splice(idx, 1);
        reject(new Error('워커 대기 중 취소되었습니다'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      waiters.push(onSlot);
    });
  };

  const release = (slot: WorkerSlotInfo): void => {
    slot.completedCount += 1;
    slot.busy = false;
    slot.currentTaskId = null;
    const next = waiters.shift();
    if (next) next(slot);
  };

  return {
    kind: 'pool',
    size: poolSize,
    slots: () => pool.map((s) => ({ ...s })),
    async execute(taskId, work, signal) {
      const slot = await acquire(taskId, signal);
      try {
        return await work(slot.workerId);
      } finally {
        release(slot);
      }
    },
  };
}

/** 부모 한도를 초과하는 서브에이전트 한도 요청을 거부한다 */
export function validateSubagentLimits(parent: TaskLimits | undefined, child: TaskLimits | undefined): void {
  if (!parent || !child) return;
  if (parent.minutes !== undefined && child.minutes !== undefined && child.minutes > parent.minutes) {
    throw new Error(`서브에이전트 시간 한도(${child.minutes}분)가 부모 한도(${parent.minutes}분)를 초과합니다`);
  }
  if (parent.rounds !== undefined && child.rounds !== undefined && child.rounds > parent.rounds) {
    throw new Error(`서브에이전트 라운드 한도(${child.rounds})가 부모 한도(${parent.rounds})를 초과합니다`);
  }
  if (parent.costUsd != null && child.costUsd != null && child.costUsd > parent.costUsd) {
    throw new Error(`서브에이전트 비용 한도($${child.costUsd})가 부모 한도($${parent.costUsd})를 초과합니다`);
  }
}
