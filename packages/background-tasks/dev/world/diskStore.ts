import type { LocalStore } from 'local-store';
import type { TaskStore } from '../../src/index';

const SPACE = 'background-tasks';

/** 일과 결과를 담는 표. 앱에 이을 때는 앱의 표 목록과 마이그레이션에 이것을 더한다 */
export const JOB_TABLES = { background_jobs: [] } as const;

/** local-store에 적는다 */
export function diskStore({ records: { background_jobs: jobs } }: LocalStore<typeof JOB_TABLES>): TaskStore {
  const put = (id: string, body: unknown) => jobs.put({ id, workspaceId: SPACE, keys: {}, body });
  const all = () => jobs.list({ workspaceId: SPACE }) as Promise<{ type: string; jobId: string; itemId?: string; body: unknown }[]>;
  return {
    load: async () => (await all()).filter(({ type }) => type === 'job').map(({ body }) => body),
    save: (job) => put(`job:${job.id}`, { type: 'job', jobId: job.id, body: job }),
    saveResult: (jobId, itemId, result) => put(`result:${itemId}`, { type: 'result', jobId, itemId, body: result }),
    readResult: async (_jobId, itemId) => ((await jobs.get(`result:${itemId}`)) as { body: unknown } | null)?.body ?? null,
    async remove(jobId) {
      const results = (await all()).filter((row) => row.type === 'result' && row.jobId === jobId).map(({ itemId }) => `result:${itemId}`);
      await jobs.remove({ ids: [`job:${jobId}`, ...results] });
    },
  };
}

/** 앱이 갑자기 꺼진 것을 흉내 낸다. cut 뒤에 적으려는 것은 디스크에 닿지 않는다 */
export function cuttableStore(store: TaskStore): TaskStore & { cut: () => void } {
  let dead = false;
  return {
    load: store.load,
    readResult: store.readResult,
    save: async (job) => (dead ? undefined : store.save(job)),
    saveResult: async (jobId, itemId, result) => (dead ? undefined : store.saveResult(jobId, itemId, result)),
    remove: async (jobId) => (dead ? undefined : store.remove(jobId)),
    cut: () => void (dead = true),
  };
}
