import type { TaskId } from 'contracts';
import { Sequencer } from '../../../base/common/async';
import { Emitter } from '../../../base/common/event';
import { Disposable } from '../../../base/common/lifecycle';
import { ITaskPipeline } from '../../pipeline/common/taskPipeline';
import { registerSingleton } from '../../instantiation/common/extensions';
import { AppError } from '../../ipc/common/appError';
import { IWindowChannel } from '../../ipc/common/channels';
import { IDatabase } from '../../storage/common/storage';
import { RecordStore } from '../../storage/node/recordStore';
import { IWorkspaceHostService } from '../../workspaces/common/workspaces';
import { BeginTask, EndTask, GetUnfinishedTasks, IApprovalHostService, ITaskHostService, TaskEnded, TaskState } from '../common/agentTasks';

type EndedHow = 'done' | 'stopped' | 'failed' | 'cut';

/** 시킨 일의 진행. 권한과 범위를 검사하는 쪽은 여기 적힌 것만 믿는다 */
class TaskHostService extends Disposable implements ITaskHostService {
  private readonly begun = this.register(new Emitter<{ taskId: TaskId }>());
  readonly onDidBegin = this.begun.event;
  private readonly ended = this.register(new Emitter<{ taskId: TaskId; how: EndedHow }>());
  readonly onDidEnd = this.ended.event;
  private readonly records;
  private readonly running = new Map<TaskId, { state: TaskState; abort: AbortController }>();
  private readonly sequence = new Sequencer();

  constructor(
    private readonly channel: IWindowChannel,
    database: IDatabase, workspaces: IWorkspaceHostService, approvals: IApprovalHostService, pipeline: ITaskPipeline) {
    super();
    this.records = new RecordStore(database.records.runs, TaskState, workspaces, ({ run }) => ({ id: run.request.taskId, keys: { conversation_id: run.request.conversationId, status: run.status } }));

    this.register(
      channel.handle(BeginTask, async ({ request }) => {
        if (this.running.has(request.taskId)) throw new AppError('conflict', '이미 하고 있는 일입니다');
        await pipeline.enter({ feature: 'ai.composer' });
        const previous = await this.records.get(request.taskId);
        if (previous && !request.resume) throw new AppError('conflict', '이미 있는 작업 번호입니다');
        const allowed = [...new Set([...request.allowed, ...(await approvals.alwaysGranted())])];
        // 늘 허락한 것은 물을 때마다 새로 본다. 여기 적어 두면 거두어도 이 일에는 남는다
        const state: TaskState = previous
          ? { ...previous, run: { ...previous.run, request, status: 'working', updatedAt: Date.now() } }
          : { run: { request, todos: [], decisions: [], jobIds: [], agents: [{ agentId: 'main', parentId: null, name: '에이전트', kind: 'main', status: 'working' }], usage: { minutes: 0, rounds: 0, cost: 0 }, status: 'working', updatedAt: Date.now() }, excluded: [], granted: [] };
        await this.records.put(state);
        this.running.set(request.taskId, { state, abort: new AbortController() });
        this.begun.fire({ taskId: request.taskId });
        return { allowed };
      }),
    );
    this.register(channel.handle(EndTask, ({ taskId, how }) => this.end(taskId, how)));
    this.register(
      channel.handle(GetUnfinishedTasks, async () => {
        const states = (await Promise.all((['working', 'waiting', 'cut'] as const).map((status) => this.records.list({ keys: { status } })))).flat();
        // 하고 있지 않은데 하는 중으로 남은 것은, 끝났다는 말 없이 앱이 꺼진 것이다
        const cut = states.filter(({ run }) => run.status !== 'cut' && !this.running.has(run.request.taskId)).map((state): TaskState => ({ ...state, run: { ...state.run, status: 'cut' } }));
        await this.records.put(...cut);
        return { runs: [...states.filter(({ run }) => run.status === 'cut'), ...cut].map(({ run }) => run) };
      }),
    );
    this.register(workspaces.onDidChange(() => {
      for (const { abort } of this.running.values()) abort.abort();
      this.running.clear();
    }));
  }

  private async end(taskId: TaskId, how: EndedHow): Promise<void> {
    const entry = this.running.get(taskId);
    if (!entry) {
      if (!(await this.records.get(taskId))) throw new AppError('not_found', '없는 일입니다');
      return;
    }
    await this.update(taskId, (state) => ({ ...state, granted: [], run: { ...state.run, status: how, agents: state.run.agents.map((agent) => (['working', 'waiting'].includes(agent.status) ? { ...agent, status: how === 'cut' ? 'stopped' : how } : agent)) } }));
    // 에이전트가 끝났다는 말과 사람이 멈춘 것이 함께 와도 한 번만 알린다
    if (!this.running.delete(taskId)) return;
    entry.abort.abort();
    this.ended.fire({ taskId, how });
    this.channel.notify(TaskEnded, { taskId, how });
  }
  async finish(taskId: TaskId, how: 'done' | 'stopped' | 'failed'): Promise<void> {
    if (this.running.has(taskId)) await this.end(taskId, how);
  }
  async cutAll(): Promise<void> {
    await Promise.all([...this.running.keys()].map((taskId) => this.end(taskId, 'cut')));
  }

  requireRunning(taskId: TaskId): TaskState {
    const entry = this.running.get(taskId);
    if (!entry) throw new AppError('denied', '맡지 않았거나 끝난 일입니다');
    return entry.state;
  }
  async get(taskId: TaskId): Promise<TaskState | null> {
    return this.running.get(taskId)?.state ?? this.records.get(taskId);
  }
  signalOf(taskId: TaskId): AbortSignal {
    return this.running.get(taskId)?.abort.signal ?? AbortSignal.abort();
  }
  update(taskId: TaskId, change: (state: TaskState) => TaskState): Promise<TaskState> {
    return this.sequence.run(taskId, async () => {
      const state = await this.get(taskId);
      if (!state) throw new AppError('not_found', '없는 일입니다');
      const changed = change(state);
      const next = { ...changed, run: { ...changed.run, updatedAt: Date.now() } };
      await this.records.put(next);
      const entry = this.running.get(taskId);
      if (entry) entry.state = next;
      return next;
    });
  }

  override dispose(): void {
    for (const { abort } of this.running.values()) abort.abort();
    super.dispose();
  }
}
registerSingleton(ITaskHostService, TaskHostService, [IWindowChannel, IDatabase, IWorkspaceHostService, IApprovalHostService, ITaskPipeline]);
