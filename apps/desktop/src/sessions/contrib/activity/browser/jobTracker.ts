import type { JobId, JobInfo, TaskId } from 'contracts';
import { Disposable } from '../../../../base/common/lifecycle';
import { mapObservable, ObservableValue, type IObservable } from '../../../../base/common/observable';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { JobChanged } from '../../../../platform/jobs/common/jobs';

export const IJobTracker = createServiceIdentifier<IJobTracker>('jobTracker');
export interface IJobTracker {
  /** 그 일이 맡겨서 아직 도는 것 */
  runningOf(taskId: TaskId): IObservable<readonly JobInfo[]>;
}

class JobTracker extends Disposable implements IJobTracker {
  private readonly jobs = new ObservableValue<ReadonlyMap<JobId, { job: JobInfo; taskId: TaskId }>>(new Map());
  private readonly byTask = new Map<TaskId, IObservable<readonly JobInfo[]>>();

  constructor(channel: IContractChannel) {
    super();
    this.register(
      channel.on(JobChanged, ({ job, taskId }) => {
        if (taskId === null) return;
        const next = new Map(this.jobs.get());
        if (job.status === 'queued' || job.status === 'running') next.set(job.jobId, { job, taskId });
        else next.delete(job.jobId);
        this.jobs.set(next);
      }),
    );
  }
  runningOf(taskId: TaskId): IObservable<readonly JobInfo[]> {
    let own = this.byTask.get(taskId);
    if (!own) this.byTask.set(taskId, (own = mapObservable(this.jobs, (jobs) => [...jobs.values()].filter((each) => each.taskId === taskId).map(({ job }) => job))));
    return own;
  }
}
registerSingleton(IJobTracker, JobTracker, [IWorkbenchChannel]);
