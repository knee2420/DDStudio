import { createBackgroundTasks, TaskError, type BackgroundTasks, type JobView, type SeatStatus, type SubmitRequest, type TaskKind } from 'background-tasks';
import type { ErrorCode } from 'contracts';
import { Sequencer } from '../../../base/common/async';
import { Emitter, onUnexpectedError } from '../../../base/common/event';
import { Disposable, toDisposable } from '../../../base/common/lifecycle';
import { ITaskHostService } from '../../agentTasks/common/agentTasks';
import { IRequestPipeline } from '../../pipeline/common/requestPipeline';
import type { Feature } from '../../entitlement/common/features';
import { registerSingleton } from '../../instantiation/common/extensions';
import { AppError } from '../../ipc/common/appError';
import { IWindowChannel } from '../../ipc/common/channels';
import { ILogService } from '../../log/common/log';
import { IDatabase } from '../../storage/common/storage';
import { ITelemetryService } from '../../telemetry/common/telemetry';
import {
  AnswerBackgroundTask,
  BackgroundTasksChanged,
  BY_PERSON,
  describeItems,
  ForgetBackgroundTask,
  GetBackgroundTask,
  GetBackgroundTasks,
  IBackgroundTasksHostService,
  MarkBackgroundTaskSeen,
  RerunBackgroundTask,
  StopBackgroundTask,
  type TaskSummary,
} from '../common/backgroundTasks';
import { measureTasks } from './taskMeter';
import { createTaskStore } from './taskStore';

/** 앱 전체에서 함께 쓰는 수. 종류의 uses에는 여기 있는 이름만 적을 수 있다 */
export const TASK_RESOURCES = {
  network: 8,
  cpu: 2,
  model: 4,
  /** 사람이 문서에서 바로 시킨 것. 대화가 밀려 있어도 기다리지 않게 자리를 따로 둔다 */
  asked: 32,
} as const;
/** 끝난 것은 이만큼만 남긴다. 세션에 딸린 것은 제 기록이 세션에 있어, 세션마다 마지막 하나만 이만큼 남긴다 */
const KEEP_FINISHED = 200;
const KEEP_ENDS_ITSELF = 50;
const NOTIFY_MS = 150;
const CLOSE_GRACE_MS = 3_000;

const CODES: Readonly<Record<string, ErrorCode>> = { unknown_job: 'not_found', unknown_kind: 'not_found', bad_input: 'invalid', empty: 'invalid', too_many: 'too_large', too_deep: 'invalid', nothing_to_do: 'invalid', too_many_reruns: 'invalid', still_running: 'conflict', not_allowed: 'needs_plan', stopped: 'cancelled', closed: 'cancelled' };
/** 통로를 건너도 종류가 남게 바꾼다 */
const plain = async <T>(work: Promise<T>): Promise<T> => {
  try {
    return await work;
  } catch (error) {
    throw error instanceof TaskError ? new AppError(CODES[error.code] ?? 'io_error', error.message, { cause: error }) : error;
  }
};

class BackgroundTasksHostService extends Disposable implements IBackgroundTasksHostService {
  private readonly finished = this.register(new Emitter<JobView>());
  readonly onDidFinish = this.finished.event;
  private readonly changes = this.register(new Emitter<string>());
  readonly onDidChange = this.changes.event;
  private readonly tasks: BackgroundTasks;
  private readonly meter: { dispose(): void };
  private changed = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private closing: Promise<void> | undefined;
  private readonly endsItself = new Set<string>();
  /** 잇따라 끝나도 같은 것을 두 번 지우지 않게 차례로 한다 */
  private readonly tidying = new Sequencer();
  private readonly sessionOfOwner = new Map<string, string | null>();
  private readonly sessionOfKind = new Map<string, (input: unknown) => string | null>();
  /** 켜는 도중에 맡긴 것은 다 켜질 때까지 기다린다 */
  private opened: Promise<unknown> | undefined;

  constructor(
    private readonly channel: IWindowChannel,
    database: IDatabase,
    private readonly agentTasks: ITaskHostService,
    requests: IRequestPipeline,
    private readonly telemetry: ITelemetryService,
    private readonly log: ILogService,
  ) {
    super();
    this.tasks = createBackgroundTasks({
      resources: TASK_RESOURCES,
      store: createTaskStore(database),
      stopGraceMs: CLOSE_GRACE_MS,
      async admit({ kind, feature }) {
        // 막힌 까닭과 안내는 통로가 던지는 것을 그대로 쓴다
        await requests.run({ name: kind, from: 'host', feature: feature as Feature | null }, () => undefined);
        return null;
      },
      onError: (error, what) => onUnexpectedError(new Error(`뒤에서 도는 일: ${what}`, { cause: error })),
    });
    this.meter = measureTasks(this.tasks, TASK_RESOURCES, telemetry, (job) => this.sessionOf(job));
    this.register(toDisposable(this.tasks.onChange((jobId) => this.announce(jobId))));
    this.register(toDisposable(this.tasks.onFinished((job) => {
      this.finished.fire(job);
      if (job.parent === null) void this.tidying.run('', () => this.tidy()).catch(onUnexpectedError);
    })));
    // 시킨 일을 멈추면 맡긴 일도 함께 멈춘다
    this.register(agentTasks.onDidEnd(({ taskId, how }) => how !== 'done' && void this.stopOf(taskId).catch(onUnexpectedError)));
    this.register(toDisposable(() => clearTimeout(this.timer)));

    this.register(channel.handle(GetBackgroundTasks, () => ({ jobs: this.tasks.list().map((job) => this.summarize(job)), seats: this.seats().filter(({ name }) => Object.hasOwn(TASK_RESOURCES, name)) })));
    this.register(channel.handle(GetBackgroundTask, ({ jobId }) => {
      const job = this.tasks.get(jobId);
      return { job: job && { ...this.summarize(job), items: job.items } };
    }));
    this.register(channel.handle(StopBackgroundTask, async ({ id }) => (await this.stop(id), {})));
    this.register(channel.handle(RerunBackgroundTask, async ({ jobId, keys }) => (await this.rerun(jobId, keys ?? undefined), {})));
    this.register(channel.handle(AnswerBackgroundTask, ({ itemId, value }) => ({ answered: this.answer(itemId, value) })));
    this.register(channel.handle(ForgetBackgroundTask, async ({ jobId }) => (await plain(this.tasks.forget(jobId)), {})));
    this.register(channel.handle(MarkBackgroundTaskSeen, async ({ jobId }) => (await plain(this.tasks.markSeen(jobId)), {})));
  }

  registerKind(kind: TaskKind, { endsItself = false, sessionOf }: { endsItself?: boolean; sessionOf?: (input: unknown) => string | null } = {}): void {
    if (endsItself) this.endsItself.add(kind.name);
    if (sessionOf) this.sessionOfKind.set(kind.name, sessionOf);
    this.register(toDisposable(this.tasks.register(kind)));
  }
  async start(): Promise<void> {
    const opening = this.telemetry.measure('tasks.open', async (measurement) => {
      const found = await this.tasks.open();
      measurement.set({ ...found });
      return found;
    });
    this.opened = opening;
    const { continued, interrupted, unreadable } = await opening;
    if (continued + interrupted + unreadable > 0) this.log.info(`뒤에서 도는 일: 이어 함 ${continued}, 끊김 ${interrupted}, 못 읽음 ${unreadable}`);
    await this.readOwners();
    await this.tidying.run('', () => this.tidy());
  }
  /** 맡긴 에이전트의 줄은 정리되어 없을 수 있어, 그 일의 기록에서 세션을 읽어 둔다 */
  private async readOwners(): Promise<void> {
    for (const owner of new Set(this.tasks.list().filter(({ parent }) => parent === null).map((job) => job.owner))) {
      if (owner === BY_PERSON) continue;
      const state = await this.agentTasks.get(owner).catch(() => null);
      if (state) this.sessionOfOwner.set(owner, state.run.request.conversationId);
    }
  }
  /** 돌리는 줄은 오래 쌓지 않는다. 시킨 말과 결과는 세션에 남아 있다. 아래에 딸린 것은 위의 것과 함께 지워진다 */
  private tidy(): Promise<void> {
    return this.telemetry.measure('tasks.tidy', async (measurement) => measurement.set(await this.forgetOld()));
  }
  private async forgetOld(): Promise<{ jobs: number; forgotten: number }> {
    const top = this.tasks.list().filter((job) => job.parent === null);
    const seen = new Set<string>();
    const old: JobView[] = [];
    const own: JobView[] = [];
    const others: JobView[] = [];
    for (const job of top) {
      const isOwn = this.endsItself.has(job.kind);
      const sessionId = isOwn ? this.sessionOf(job) : null;
      const isOlder = sessionId !== null && seen.has(sessionId);
      if (sessionId !== null) seen.add(sessionId);
      if (job.finishedAt === null) continue;
      if (isOlder) old.push(job);
      else (isOwn ? own : others).push(job);
    }
    let forgotten = 0;
    for (const { id } of [...old, ...own.slice(KEEP_ENDS_ITSELF), ...others.slice(KEEP_FINISHED)]) {
      // 그사이 사람이 지웠을 수 있다
      if (!this.tasks.get(id)) continue;
      await this.tasks.forget(id);
      this.announce(id);
      forgotten += 1;
    }
    return { jobs: top.length, forgotten };
  }
  private sessionOf(job: JobView): string | null {
    const read = this.sessionOfKind.get(job.kind);
    const [item] = job.items;
    if (read && item) {
      try {
        // 세션을 적기 전의 것은 맡긴 일의 기록에서 읽어 둔 것을 쓴다
        return read(this.tasks.input(item.id)) ?? this.sessionOfOwner.get(job.owner) ?? null;
      } catch {
        return this.sessionOfOwner.get(job.owner) ?? null;
      }
    }
    if (job.parent) {
      const above = this.tasks.get(job.parent.jobId);
      return above && this.sessionOf(above);
    }
    if (job.owner === BY_PERSON) return null;
    // 에이전트가 맡긴 것은 그 일의 세션에 딸린다. 목록을 그릴 때마다 묻므로 한 번만 찾는다
    const known = this.sessionOfOwner.get(job.owner);
    if (known !== undefined) return known;
    const above = this.tasks.list().find(({ owner, kind }) => owner === job.owner && this.sessionOfKind.has(kind));
    const found = above ? this.sessionOf(above) : null;
    if (found !== null) this.sessionOfOwner.set(job.owner, found);
    return found;
  }
  close(): Promise<void> {
    this.closing ??= this.tasks.close().finally(() => this.meter.dispose());
    return this.closing;
  }

  async submit(request: SubmitRequest): Promise<JobView> {
    await this.opened;
    return plain(this.tasks.submit(request));
  }
  wait(jobId: string, signal?: AbortSignal): Promise<JobView> {
    return plain(this.tasks.wait(jobId, signal));
  }
  async rerun(jobId: string, keys?: string[]): Promise<JobView> {
    if (this.endsItself.has(this.tasks.get(jobId)?.kind ?? '')) throw new AppError('invalid', '시킨 곳에서 다시 하세요');
    return plain(this.tasks.rerun(jobId, keys));
  }
  stop(id: string): Promise<void> {
    return plain(this.tasks.stop(id));
  }
  answer(itemId: string, value: unknown): boolean {
    return this.tasks.answer(itemId, value);
  }
  get(jobId: string): JobView | null {
    return this.tasks.get(jobId);
  }
  input(itemId: string): unknown {
    return this.tasks.input(itemId);
  }
  result(itemId: string): Promise<unknown> {
    return plain(this.tasks.result(itemId));
  }
  childrenOf(jobId: string): JobView[] {
    return this.tasks.list().filter(({ parent }) => parent?.jobId === jobId);
  }
  seats(): SeatStatus[] {
    return this.tasks.seats();
  }

  private async stopOf(owner: string): Promise<void> {
    await Promise.all(this.tasks.list().filter((job) => job.owner === owner && job.finishedAt === null && !this.endsItself.has(job.kind)).map(({ id }) => this.tasks.stop(id)));
  }
  private summarize(job: JobView): TaskSummary {
    const summary = toSummary(job);
    return { ...summary, sessionId: this.sessionOf(job), canRerun: summary.canRerun && !this.endsItself.has(job.kind) };
  }
  /** 항목마다 여러 번 바뀐다. 모아서 번호만 보낸다 */
  private announce(jobId: string): void {
    this.changes.fire(jobId);
    this.changed.add(jobId);
    this.timer ??= setTimeout(() => {
      this.timer = undefined;
      const jobIds = [...this.changed];
      this.changed = new Set();
      this.channel.notify(BackgroundTasksChanged, { jobIds });
    }, NOTIFY_MS);
  }
  override dispose(): void {
    void this.close().catch(onUnexpectedError);
    super.dispose();
  }
}

const toSummary = ({ id, kind, label, title, owner, parent, status, counts, items, createdAt, finishedAt, seen, known }: JobView): Omit<TaskSummary, 'sessionId'> => ({
  id,
  kind,
  label,
  title,
  taskId: owner === BY_PERSON ? null : owner,
  parentId: parent?.jobId ?? null,
  status,
  counts,
  overdue: items.filter((item) => item.overdue).length,
  createdAt,
  finishedAt,
  seen,
  note: describeItems(items),
  canRerun: known && finishedAt !== null && counts.done < items.length,
});

registerSingleton(IBackgroundTasksHostService, BackgroundTasksHostService, [IWindowChannel, IDatabase, ITaskHostService, IRequestPipeline, ITelemetryService, ILogService]);
