import type { JobId, JobInfo } from 'contracts';
import type { Task } from 'local-store';
import { z } from 'zod';
import { Emitter, onUnexpectedError } from '../../../base/common/event';
import { createId } from '../../../base/common/ids';
import { Disposable } from '../../../base/common/lifecycle';
import { ITaskHostService } from '../../agentTasks/common/agentTasks';
import { registerSingleton } from '../../instantiation/common/extensions';
import { AppError } from '../../ipc/common/appError';
import { IWindowChannel } from '../../ipc/common/channels';
import { IDatabase } from '../../storage/common/storage';
import { ControlJob, IJobHostService, JobChanged, type JobKind, type JobOwner } from '../common/jobs';

const LEASE_MS = 60_000;
/** 한 번에 도는 수. 자료를 여는 일꾼의 수보다 많아도 줄을 서므로 괜찮다 */
const PARALLEL = 2;
const Payload = z.object({ owner: z.object({ taskId: z.string(), agentId: z.string() }).nullable(), data: z.unknown() });

interface Live {
  done: number | null;
  total: number | null;
  needs: JobInfo['needs'];
  skipped: Set<number>;
  first: number[];
  abort: AbortController;
}

class JobHostService extends Disposable implements IJobHostService {
  private readonly changed = this.register(new Emitter<{ job: JobInfo; owner: JobOwner | null; error: string | null }>());
  readonly onDidChange = this.changed.event;
  private readonly kinds = new Map<string, JobKind<any>>();
  private readonly live = new Map<JobId, Live>();
  private started = false;
  private busy = 0;

  constructor(
    private readonly channel: IWindowChannel,
    private readonly database: IDatabase,
    tasks: ITaskHostService,
  ) {
    super();
    this.register(channel.handle(ControlJob, async ({ jobId, action, pages }) => ({ job: await this.control(jobId, action, pages) })));
    // 시킨 일을 멈추면 맡긴 일도 함께 멈춘다
    this.register(tasks.onDidEnd(({ taskId, how }) => how !== 'done' && void this.stopOf(taskId).catch(onUnexpectedError)));
  }

  registerKind<P>(kind: JobKind<P>): void {
    this.kinds.set(kind.kind, kind);
  }
  async enqueue<P>({ kind }: JobKind<P>, payload: P, owner: JobOwner | null = null): Promise<JobInfo> {
    const { task } = await this.database.tasks.enqueue({ id: createId('job'), kind, payload: { owner, data: payload }, maxAttempts: 2 });
    this.liveOf(task.id);
    this.pump();
    return this.toInfo(task);
  }
  async get(jobId: JobId): Promise<{ job: JobInfo; payload: unknown; error: string | null } | null> {
    const task = await this.database.tasks.get(jobId);
    return task && { job: this.toInfo(task), payload: Payload.parse(task.payload).data, error: task.error };
  }
  async whenDone(jobId: JobId, signal?: AbortSignal): Promise<JobInfo> {
    const settled = (job: JobInfo, error: string | null): JobInfo | null => {
      if (job.status === 'succeeded') return job;
      if (job.status === 'cancelled') throw new AppError('cancelled', '맡긴 일을 멈췄습니다');
      if (job.status === 'failed') throw new AppError('io_error', error ?? '맡긴 일을 하지 못했습니다');
      return null;
    };
    return new Promise((resolve, reject) => {
      const finish = (work: () => JobInfo | null) => {
        try {
          const job = work();
          if (!job) return;
          resolve(job);
        } catch (error) {
          reject(error as Error);
        }
        listening.dispose();
        signal?.removeEventListener('abort', onAbort);
      };
      const onAbort = () => finish(() => settled({ jobId, kind: '', status: 'cancelled', done: null, total: null, needs: null }, null));
      const listening = this.onDidChange(({ job, error }) => job.jobId === jobId && finish(() => settled(job, error)));
      signal?.addEventListener('abort', onAbort);
      if (signal?.aborted) onAbort();
      this.get(jobId).then((found) => found && finish(() => settled(found.job, found.error)), reject);
    });
  }

  async control(jobId: JobId, action: 'skip' | 'first' | 'stop', pages: readonly number[] | null): Promise<JobInfo> {
    const live = this.liveOf(jobId);
    if (action === 'stop') {
      await this.database.tasks.cancel(jobId);
      live.abort.abort();
    } else if (action === 'skip') for (const page of pages ?? []) live.skipped.add(page);
    else live.first = [...(pages ?? []), ...live.first];
    const task = await this.database.tasks.get(jobId);
    if (!task) throw new AppError('not_found', '없는 일입니다');
    this.announce(task);
    return this.toInfo(task);
  }

  start(): void {
    this.started = true;
    void this.database.tasks.recover('all').then(() => this.pump(), onUnexpectedError);
  }
  private pump(): void {
    if (!this.started) return;
    while (this.busy < PARALLEL) {
      this.busy += 1;
      void this.runNext()
        .catch((error: unknown) => {
          onUnexpectedError(error);
          return false;
        })
        .then((ran) => {
          this.busy -= 1;
          if (ran) this.pump();
        });
    }
  }
  private async runNext(): Promise<boolean> {
    const { tasks } = this.database;
    const task = await tasks.claimNext({ leaseMs: LEASE_MS, kinds: [...this.kinds.keys()] });
    if (!task) return false;
    const live = this.liveOf(task.id);
    const renew = setInterval(() => void tasks.extendLease(task, LEASE_MS).then((kept) => !kept && live.abort.abort(), onUnexpectedError), LEASE_MS / 3);
    this.announce(task);
    try {
      const kind = this.kinds.get(task.kind)!;
      await kind.run(kind.payload.parse(Payload.parse(task.payload).data), {
        jobId: task.id,
        signal: live.abort.signal,
        progress: (done, total) => {
          Object.assign(live, { done, total });
          this.announce(task);
        },
        needs: (what) => {
          live.needs = what;
          this.announce(task);
        },
        isSkipped: (page) => live.skipped.has(page),
        inOrder: (pages) => {
          const first = live.first.filter((page) => pages.includes(page));
          return [...new Set([...first, ...pages])];
        },
      });
      await tasks.complete(task);
    } catch (error) {
      const failure = AppError.from(error);
      if (live.abort.signal.aborted) await tasks.cancel(task.id);
      else await tasks.fail(task, failure.message, { retry: failure.retryable });
    } finally {
      clearInterval(renew);
    }
    const after = await tasks.get(task.id);
    if (after) this.announce(after);
    return true;
  }

  private async stopOf(taskId: string): Promise<void> {
    const waiting = (await Promise.all((['queued', 'running'] as const).map((status) => this.database.tasks.list({ status, limit: 500 })))).flat();
    for (const task of waiting) if (Payload.safeParse(task.payload).data?.owner?.taskId === taskId) await this.control(task.id, 'stop', null);
  }
  private liveOf(jobId: JobId): Live {
    let live = this.live.get(jobId);
    if (!live) this.live.set(jobId, (live = { done: null, total: null, needs: null, skipped: new Set(), first: [], abort: new AbortController() }));
    return live;
  }
  private toInfo({ id, kind, status }: Task): JobInfo {
    const { done = null, total = null, needs = null } = this.live.get(id) ?? {};
    return { jobId: id, kind, status, done, total, needs };
  }
  private announce(task: Task): void {
    const job = this.toInfo(task);
    const owner = Payload.safeParse(task.payload).data?.owner ?? null;
    this.channel.notify(JobChanged, { job, taskId: owner?.taskId ?? null, error: task.error });
    this.changed.fire({ job, owner, error: task.error });
  }
  override dispose(): void {
    this.started = false;
    for (const { abort } of this.live.values()) abort.abort();
    super.dispose();
  }
}
registerSingleton(IJobHostService, JobHostService, [IWindowChannel, IDatabase, ITaskHostService]);
