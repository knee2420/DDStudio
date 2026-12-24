import type { Activity, CallId, TaskId } from 'contracts';
import { Emitter, onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { ObservableValue, type IObservable } from '../../../../base/common/observable';
import { ActivityChanged, GetActivity, TaskEnded } from '../../../../platform/agentTasks/common/agentTasks';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { GetEvaluation, GetRun, ITaskViewService, type TaskView } from '../common/tasks';

/** 이것이 끝나면 할 일이나 보조, 평가가 달라진다 */
const CHANGES_RUN = new Set(['task.save', 'task.finish', 'agent.spawn', 'agent.finish', 'evaluation.save']);
const EMPTY: TaskView = { activities: [], run: null, evaluation: null };

class TaskViewService extends Disposable implements ITaskViewService {
  private readonly acted = this.register(new Emitter<Activity>());
  readonly onDidAct = this.acted.event;
  private readonly views = new Map<TaskId, ObservableValue<TaskView>>();
  private readonly owners = new Map<CallId, TaskId>();
  private readonly loading = new Map<TaskId, Promise<TaskView>>();

  constructor(private readonly channel: IContractChannel) {
    super();
    this.register(
      channel.on(ActivityChanged, ({ activity }) => {
        this.merge(activity.taskId, [activity]);
        this.acted.fire(activity);
        if (activity.status !== 'running' && CHANGES_RUN.has(activity.command)) this.refresh(activity.taskId).catch(onUnexpectedError);
      }),
    );
    this.register(channel.on(TaskEnded, ({ taskId }) => void this.refresh(taskId).catch(onUnexpectedError)));
  }

  taskOf(callId: CallId): TaskId | null {
    return this.owners.get(callId) ?? null;
  }
  viewOf(taskId: TaskId): IObservable<TaskView> {
    return this.view(taskId);
  }
  load(taskId: TaskId): Promise<TaskView> {
    let loading = this.loading.get(taskId);
    if (!loading) {
      loading = (async () => {
        const { activities } = await this.channel.call(GetActivity, { taskId });
        this.merge(taskId, activities);
        await this.refresh(taskId);
        return this.view(taskId).get();
      })();
      this.loading.set(taskId, loading);
      // 실패한 것은 다음에 다시 받는다
      loading.catch(() => this.loading.delete(taskId));
    }
    return loading;
  }

  private view(taskId: TaskId): ObservableValue<TaskView> {
    let view = this.views.get(taskId);
    if (!view) this.views.set(taskId, (view = new ObservableValue(EMPTY)));
    return view;
  }
  private merge(taskId: TaskId, incoming: readonly Activity[]): void {
    for (const { callId } of incoming) this.owners.set(callId, taskId);
    const rows = new Map(this.view(taskId).get().activities.map((activity) => [activity.callId, activity]));
    // 다시 받은 것이 방금 온 소식보다 오래됐을 수 있다
    for (const activity of incoming) if ((rows.get(activity.callId)?.seq ?? -1) < activity.seq) rows.set(activity.callId, activity);
    this.view(taskId).update((view) => ({ ...view, activities: [...rows.values()] }));
  }
  private async refresh(taskId: TaskId): Promise<void> {
    const [{ run }, { evaluation }] = await Promise.all([this.channel.call(GetRun, { taskId }), this.channel.call(GetEvaluation, { taskId })]);
    this.view(taskId).update((view) => ({ ...view, run, evaluation }));
  }
}
registerSingleton(ITaskViewService, TaskViewService, [IWorkbenchChannel]);
