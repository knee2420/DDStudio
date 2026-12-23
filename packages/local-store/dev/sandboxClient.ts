import type { Session, StoreOverview, StoreTable, Task, TaskClaim } from '../src/index';
import type { LabReport, LabScenario, QueueState } from './sandboxContract';

async function request<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(
    `/api/store${path}`,
    body === undefined
      ? undefined
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  );
  const json = (await res.json()) as { code?: string; message?: string };
  if (!res.ok) throw new Error(`[${json.code}] ${json.message}`);
  return json as T;
}

export const sandbox = {
  overview: () => request<StoreOverview>('/overview'),
  table: (name: StoreTable) => request<{ rows: Record<string, unknown>[] }>(`/table?name=${name}`),
  addSample: () => request<Session>('/sample', {}),
  deleteSession: (id: string) => request<{ deleted: boolean }>('/delete-session', { id }),
  queue: () => request<QueueState>('/tasks'),
  enqueueTask: (idempotencyKey?: string) => request<{ task: Task; created: boolean }>('/tasks/enqueue', { idempotencyKey }),
  claimTask: () => request<{ task: Task | null }>('/tasks/claim', {}),
  completeTask: ({ id, attempts }: TaskClaim) => request<{ ok: boolean }>('/tasks/complete', { id, attempts }),
  failTask: ({ id, attempts }: TaskClaim) => request<{ task: Task | null }>('/tasks/fail', { id, attempts }),
  cancelTask: ({ id, attempts }: TaskClaim) => request<{ ok: boolean }>('/tasks/cancel', { id, attempts }),
  restartApp: () => request<{ requeued: number; failed: number }>('/tasks/restart', {}),
  backup: () => request<{ file: string }>('/backup', {}),
  reset: () => request<StoreOverview>('/reset', {}),
  runMigrationLab: (scenario: LabScenario) => request<LabReport>('/migration-lab', { scenario }),
};
