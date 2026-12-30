import { ReviewFile } from 'contracts';
import { Disposable } from '../../../../base/common/lifecycle';
import { ITaskHostService } from '../../../../platform/agentTasks/common/agentTasks';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../platform/storage/node/recordStore';
import { serveRecords } from '../../../../platform/storage/node/serveRecords';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { JobOutcome, ListPendingEdits, OutcomeRecords, type PendingEdits } from '../common/jobOutcomes';

class JobOutcomesHost extends Disposable {
  constructor(channel: IWindowChannel, database: IDatabase, workspaces: IWorkspaceHostService, tasks: ITaskHostService) {
    super();
    const store = new RecordStore(database.records.job_outcomes, JobOutcome, workspaces, ({ jobId }) => ({ id: jobId, keys: {} }));
    // 이미 한 일의 기록이라 요금제가 막지 않는다
    this.register(serveRecords(channel, OutcomeRecords, store, { idOf: ({ jobId }) => jobId, require: () => undefined, written: (record) => record }));
    const reviews = new RecordStore(database.records.reviews, ReviewFile, workspaces, ({ uri }) => ({ id: uri, keys: { uri } }));
    this.register(
      channel.handle(ListPendingEdits, async () => {
        const pending = new Map<string, PendingEdits>();
        const sessions = new Map<string, string | null>();
        for (const { uri, hunks } of await reviews.list()) {
          for (const { hunkId, taskId, alsoBy, status } of hunks) {
            if (status !== 'waiting') continue;
            for (const jobId of [taskId, ...alsoBy]) {
              if (!sessions.has(jobId)) sessions.set(jobId, (await tasks.get(jobId))?.run.request.conversationId ?? null);
              const sessionId = sessions.get(jobId);
              if (!sessionId) continue;
              const key = `${jobId}\n${uri}`;
              const known = pending.get(key) ?? { sessionId, jobId, uri, hunkIds: [] };
              pending.set(key, { ...known, hunkIds: [...known.hunkIds, hunkId] });
            }
          }
        }
        return { pending: [...pending.values()] };
      }),
    );
  }
}
hostContributions.register('jobOutcomes', JobOutcomesHost, [IWindowChannel, IDatabase, IWorkspaceHostService, ITaskHostService]);
