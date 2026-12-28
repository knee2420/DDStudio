import { Activity, type TaskId } from 'contracts';
import { Disposable } from '../../../base/common/lifecycle';
import { hostContributions } from '../../instantiation/common/contributions';
import { registerSingleton } from '../../instantiation/common/extensions';
import { IWindowChannel } from '../../ipc/common/channels';
import { IDatabase } from '../../storage/common/storage';
import { RecordStore } from '../../storage/node/recordStore';
import { IWorkspaceHostService } from '../../workspaces/common/workspaces';
import { ActivityChanged, GetActivity, IActivityHostService, IApprovalHostService, ITaskHostService } from '../common/agentTasks';

/** 한 일의 기록. 줄마다 마지막 모습만 남긴다. 읽은 글은 담지 않는다 */
class ActivityHostService extends Disposable implements IActivityHostService {
  private readonly records;
  /** 하는 중의 잦은 바뀜은 여기에만 둔다 */
  private readonly live = new Map<TaskId, { seq: number; rows: Map<string, Activity> }>();

  constructor(
    private readonly channel: IWindowChannel,
    database: IDatabase,
    workspaces: IWorkspaceHostService,
  ) {
    super();
    this.records = new RecordStore(database.records.activities, Activity, workspaces, (activity) => ({ id: activity.callId, keys: { task_id: activity.taskId } }));
    this.register(channel.handle(GetActivity, async ({ taskId, afterSeq }) => ({ activities: (await this.list(taskId)).filter((activity) => afterSeq === null || activity.seq > afterSeq) })));
    this.register(workspaces.onDidChange(() => this.live.clear()));
  }

  async publish(given: Omit<Activity, 'seq' | 'at'>): Promise<void> {
    let task = this.live.get(given.taskId);
    if (!task) {
      const saved = await this.records.list({ keys: { task_id: given.taskId } });
      // 읽는 사이에 다른 줄이 먼저 만들었을 수 있다
      task = this.live.get(given.taskId) ?? { seq: Math.max(0, ...saved.map((activity) => activity.seq)), rows: new Map(saved.map((activity) => [activity.callId, activity])) };
      this.live.set(given.taskId, task);
    }
    const before = task.rows.get(given.callId);
    const activity: Activity = { ...given, seq: ++task.seq, at: Date.now() };
    task.rows.set(given.callId, activity);
    this.channel.notify(ActivityChanged, { activity });
    if (before?.status !== activity.status || activity.status !== 'running') await this.records.put(activity);
  }
  async list(taskId: TaskId): Promise<Activity[]> {
    const live = this.live.get(taskId);
    return live ? [...live.rows.values()].sort((a, b) => a.seq - b.seq) : (await this.records.list({ keys: { task_id: taskId } })).sort((a, b) => a.seq - b.seq);
  }
}
registerSingleton(IActivityHostService, ActivityHostService, [IWindowChannel, IDatabase, IWorkspaceHostService]);

/** 화면이 먼저 물어도 답하도록 앱과 함께 켠다 */
class AgentTaskHost {
  constructor(..._services: unknown[]) {}
}
hostContributions.register('agentTasks', AgentTaskHost, [ITaskHostService, IActivityHostService, IApprovalHostService]);
