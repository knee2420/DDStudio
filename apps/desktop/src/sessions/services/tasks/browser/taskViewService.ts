import type { Activity, CallId, TaskId } from 'contracts';
import { Emitter, onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { ObservableValue, type IObservable } from '../../../../base/common/observable';
import { ActivityChanged, GetActivity, TaskEnded } from '../../../../platform/agentTasks/common/agentTasks';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { agentOfCall, GetEvaluation, GetRun, ITaskViewService, type TaskRow, type TaskView } from '../common/tasks';

/** 이것이 끝나면 할 일이나 보조, 평가가 달라진다 */
const CHANGES_RUN = new Set(['task.save', 'task.finish', 'agent.spawn', 'agent.finish', 'evaluation.save']);
const EMPTY: TaskView = { activities: [], run: null, evaluation: null };
const EMPTY_ROW: TaskRow = { activity: null, children: [] };
const PARENT = agentOfCall('' as CallId);
/** 이것이 들어갈 윗줄. 보조가 맨 처음 한 일은 보조를 부른 줄에 든다 */
const parentOf = ({ parentCallId, agentId }: Activity): CallId | null => parentCallId ?? (agentId.startsWith(PARENT) ? (agentId.slice(PARENT.length) as CallId) : null);

/** 있던 줄이면 그 자리에, 아니면 끝에 */
function placed(rows: readonly Activity[], activity: Activity): readonly Activity[] {
  const at = rows.findIndex(({ callId }) => callId === activity.callId);
  return at < 0 ? [...rows, activity] : rows.with(at, activity);
}

class TaskViewService extends Disposable implements ITaskViewService {
  private readonly acted = this.register(new Emitter<Activity>());
  readonly onDidAct = this.acted.event;
  private readonly views = new Map<TaskId, ObservableValue<TaskView>>();
  private readonly rows = new Map<CallId, ObservableValue<TaskRow>>();
  private readonly owners = new Map<CallId, TaskId>();
  private readonly loading = new Map<TaskId, Promise<TaskView>>();

  constructor(
    private readonly channel: IContractChannel,
    private readonly telemetry: ITelemetryService,
  ) {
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
  rowOf(callId: CallId): IObservable<TaskRow> {
    return this.row(callId);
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
  private row(callId: CallId): ObservableValue<TaskRow> {
    let row = this.rows.get(callId);
    if (!row) this.rows.set(callId, (row = new ObservableValue(EMPTY_ROW)));
    return row;
  }
  private merge(taskId: TaskId, incoming: readonly Activity[]): void {
    const fresh: Activity[] = [];
    for (const activity of incoming) {
      this.owners.set(activity.callId, taskId);
      const row = this.row(activity.callId);
      // 다시 받은 것이 방금 온 소식보다 오래됐을 수 있다
      if ((row.get().activity?.seq ?? -1) >= activity.seq) continue;
      fresh.push(activity);
      row.update((old) => ({ ...old, activity }));
      const parentId = parentOf(activity);
      if (parentId !== null) this.row(parentId).update((old) => ({ ...old, children: placed(old.children, activity) }));
    }
    if (fresh.length === 0) return;
    this.view(taskId).update((view) => {
      const rows = new Map(view.activities.map((activity) => [activity.callId, activity]));
      for (const activity of fresh) rows.set(activity.callId, activity);
      return { ...view, activities: [...rows.values()] };
    });
    this.telemetry.observe('render.task_rows', this.view(taskId).get().activities.length, { unit: 'count', about: { held: this.rows.size } });
  }
  private async refresh(taskId: TaskId): Promise<void> {
    const [{ run }, { evaluation }] = await Promise.all([this.channel.call(GetRun, { taskId }), this.channel.call(GetEvaluation, { taskId })]);
    this.view(taskId).update((view) => ({ ...view, run, evaluation }));
  }
}
registerSingleton(ITaskViewService, TaskViewService, [IWorkbenchChannel, ITelemetryService]);
