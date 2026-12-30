import { TaskError, type JobView } from 'background-tasks';
import { AgentId, type JobId, type JobInfo } from 'contracts';
import { z } from 'zod';
import { Emitter } from '../../../base/common/event';
import { Disposable } from '../../../base/common/lifecycle';
import { BY_PERSON, IBackgroundTasksHostService } from '../../backgroundTasks/common/backgroundTasks';
import { registerSingleton } from '../../instantiation/common/extensions';
import { AppError } from '../../ipc/common/appError';
import { IWindowChannel } from '../../ipc/common/channels';
import { ControlJob, IJobHostService, JobChanged, type JobKind, type JobOwner } from '../common/jobs';

const Input = z.object({ agentId: AgentId.nullable(), data: z.unknown() });
type Input = z.infer<typeof Input>;

/** 도는 동안에만 아는 것. 앱을 껐다 켜면 잊는다 */
interface Live {
  needs: JobInfo['needs'];
  skipped: Set<number>;
  first: number[];
}
const STATUS: Readonly<Record<JobView['status'], JobInfo['status']>> = { waiting: 'queued', running: 'running', stopping: 'running', done: 'succeeded', partial: 'succeeded', failed: 'failed', interrupted: 'failed', stopped: 'cancelled' };

/** 쪽을 하나씩 훑는 일. 줄을 세우고, 돌리고, 이어 하는 것은 backgroundTasks가 하고 여기서는 쪽을 다루는 것만 더한다 */
class JobHostService extends Disposable implements IJobHostService {
  private readonly changed = this.register(new Emitter<{ job: JobInfo; owner: JobOwner | null; error: string | null }>());
  readonly onDidChange = this.changed.event;
  private readonly kinds = new Set<string>();
  private readonly live = new Map<JobId, Live>();
  /** 마지막으로 알린 모양. 같은 것을 두 번 알리면 에이전트가 두 번 깬다 */
  private readonly told = new Map<JobId, string>();

  constructor(
    private readonly channel: IWindowChannel,
    private readonly tasks: IBackgroundTasksHostService,
  ) {
    super();
    this.register(channel.handle(ControlJob, async ({ jobId, action, pages }) => ({ job: await this.control(jobId, action, pages) })));
    this.register(tasks.onDidChange((jobId) => this.announce(jobId)));
  }

  registerKind<P>({ kind, label, payload, run }: JobKind<P>): void {
    this.kinds.add(kind);
    this.tasks.registerKind({
      name: kind,
      label,
      parse: (input) => {
        const { agentId, data } = Input.parse(input);
        return { agentId, data: payload.parse(data) };
      },
      split: (input: Input) => [{ key: 'all', label, input }],
      uses: ['cpu'],
      retry: { times: 1, baseDelayMs: 500 },
      afterRestart: 'continue',
      run: async ({ data }: Input, { jobId, signal, report }) => {
        const live = this.liveOf(jobId);
        try {
          const summary = await run(payload.parse(data), {
            jobId,
            signal,
            progress: (done, total) => report({ done, total }),
            needs: (what) => void (live.needs = what),
            isSkipped: (page) => live.skipped.has(page),
            inOrder: (pages) => [...new Set([...live.first.filter((page) => pages.includes(page)), ...pages])],
          });
          return { summary };
        } catch (error) {
          signal.throwIfAborted();
          const { code, message, retryable } = AppError.from(error);
          throw new TaskError(code, message, { temporary: retryable, cause: error });
        }
      },
    });
  }
  async enqueue<P>({ kind }: JobKind<P>, title: string, payload: P, owner: JobOwner | null = null): Promise<JobInfo> {
    const input: Input = { agentId: owner?.agentId ?? null, data: payload };
    return this.toInfo(await this.tasks.submit({ kind, title, input, owner: owner?.taskId ?? BY_PERSON }));
  }
  async get(jobId: JobId): Promise<{ job: JobInfo; payload: unknown; error: string | null } | null> {
    const job = this.find(jobId);
    return job && { job: this.toInfo(job), payload: this.inputOf(job).data, error: errorOf(job) };
  }
  async control(jobId: JobId, action: 'skip' | 'first' | 'stop', pages: readonly number[] | null): Promise<JobInfo> {
    if (!this.find(jobId)) throw new AppError('not_found', '없는 일입니다');
    const live = this.liveOf(jobId);
    if (action === 'stop') await this.tasks.stop(jobId);
    else if (action === 'skip') for (const page of pages ?? []) live.skipped.add(page);
    else live.first = [...(pages ?? []), ...live.first];
    return this.toInfo(this.find(jobId)!);
  }

  private find(jobId: JobId): JobView | null {
    const job = this.tasks.get(jobId);
    return job && this.kinds.has(job.kind) ? job : null;
  }
  private inputOf({ items }: JobView): Input {
    return Input.parse(this.tasks.input(items[0]!.id));
  }
  private liveOf(jobId: JobId): Live {
    let live = this.live.get(jobId);
    if (!live) this.live.set(jobId, (live = { needs: null, skipped: new Set(), first: [] }));
    return live;
  }
  private toInfo({ id, kind, status, items }: JobView): JobInfo {
    const progress = items[0]?.progress;
    return { jobId: id, kind, status: STATUS[status], done: progress?.done ?? null, total: progress?.total ?? null, needs: this.live.get(id)?.needs ?? null };
  }
  private announce(jobId: string): void {
    const found = this.find(jobId);
    if (!found) return;
    const job = this.toInfo(found);
    const shape = JSON.stringify(job);
    if (this.told.get(jobId) === shape) return;
    this.told.set(jobId, shape);
    const { agentId } = this.inputOf(found);
    const owner = agentId === null ? null : { taskId: found.owner, agentId };
    const error = errorOf(found);
    this.channel.notify(JobChanged, { job, taskId: owner?.taskId ?? null, error });
    this.changed.fire({ job, owner, error });
  }
}
const errorOf = ({ items }: JobView): string | null => items[0]?.failure?.message ?? null;
registerSingleton(IJobHostService, JobHostService, [IWindowChannel, IBackgroundTasksHostService]);
