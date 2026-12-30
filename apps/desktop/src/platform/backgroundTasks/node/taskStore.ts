import type { TaskStore } from 'background-tasks';
import type { IDatabase } from '../../storage/common/storage';

/** 어느 작업 폴더에도 딸리지 않는다. 폴더를 바꿔도 이어서 한다 */
const ANYWHERE = '';

/** 일은 켤 때 모두 읽으므로 작게 두고, 큰 결과는 다른 표에 두어 찾을 때만 읽는다 */
export const createTaskStore = ({ records: { background_jobs: jobs, background_results: results } }: IDatabase): TaskStore => ({
  load: () => jobs.list(),
  save: (job) => jobs.put({ id: job.id, workspaceId: ANYWHERE, keys: {}, body: job }),
  saveResult: (jobId, itemId, value) => results.put({ id: itemId, workspaceId: ANYWHERE, keys: { job_id: jobId }, body: { value } }),
  readResult: async (_jobId, itemId) => ((await results.get(itemId)) as { value: unknown } | null)?.value ?? null,
  async remove(jobId) {
    await results.remove({ keys: { job_id: jobId } });
    await jobs.remove({ ids: [jobId] });
  },
});
