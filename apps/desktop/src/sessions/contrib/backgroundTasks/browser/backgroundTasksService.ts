import { Emitter, onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { AnswerBackgroundTask, BackgroundTasksChanged, ForgetBackgroundTask, GetBackgroundTask, GetBackgroundTasks, MarkBackgroundTaskSeen, RerunBackgroundTask, StopBackgroundTask, type TaskSummary } from '../../../../platform/backgroundTasks/common/backgroundTasks';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { IBackgroundTasksService, type TaskDetail } from '../common/backgroundTasks';

class BackgroundTasksService extends Disposable implements IBackgroundTasksService {
  readonly jobs = new ObservableValue<readonly TaskSummary[] | null>(null);
  private readonly changed = this.register(new Emitter<ReadonlySet<string>>());
  readonly onDidChange = this.changed.event;
  /** 받는 동안 또 바뀌면 끝난 뒤에 한 번만 더 받는다 */
  private reading = false;
  private stale = false;

  constructor(private readonly channel: IContractChannel) {
    super();
    this.register(
      channel.on(BackgroundTasksChanged, ({ jobIds }) => {
        this.changed.fire(new Set(jobIds));
        void this.read();
      }),
    );
    void this.read();
  }
  private async read(): Promise<void> {
    this.stale = true;
    if (this.reading) return;
    this.reading = true;
    try {
      while (this.stale) {
        this.stale = false;
        this.jobs.set((await this.channel.call(GetBackgroundTasks, {})).jobs);
      }
    } catch (error) {
      onUnexpectedError(error);
    } finally {
      this.reading = false;
    }
  }

  async detail(jobId: string): Promise<TaskDetail | null> {
    return (await this.channel.call(GetBackgroundTask, { jobId })).job;
  }
  async stop(id: string): Promise<void> {
    await this.channel.call(StopBackgroundTask, { id });
  }
  async rerun(jobId: string): Promise<void> {
    await this.channel.call(RerunBackgroundTask, { jobId });
  }
  async answer(itemId: string, value: unknown): Promise<void> {
    if (!(await this.channel.call(AnswerBackgroundTask, { itemId, value })).answered) throw new AppError('not_found', '이미 답했거나 멈춘 물음입니다');
  }
  async forget(jobId: string): Promise<void> {
    await this.channel.call(ForgetBackgroundTask, { jobId });
    // 지운 것은 알림이 오지 않는다
    await this.read();
  }
  async markSeen(jobId: string): Promise<void> {
    await this.channel.call(MarkBackgroundTaskSeen, { jobId });
  }
}
registerSingleton(IBackgroundTasksService, BackgroundTasksService, [IWorkbenchChannel]);
