import type { JobRecord, TaskStore } from './types';

/** 앱을 끄면 사라지는 저장소 */
export function memoryStore(): TaskStore {
  const jobs = new Map<string, JobRecord>();
  const results = new Map<string, Map<string, unknown>>();
  return {
    load: async () => structuredClone([...jobs.values()]),
    save: async (job) => void jobs.set(job.id, structuredClone(job)),
    async saveResult(jobId, itemId, result) {
      const own = results.get(jobId) ?? new Map<string, unknown>();
      results.set(jobId, own.set(itemId, structuredClone(result)));
    },
    readResult: async (jobId, itemId) => structuredClone(results.get(jobId)?.get(itemId) ?? null),
    async remove(jobId) {
      jobs.delete(jobId);
      results.delete(jobId);
    },
  };
}
