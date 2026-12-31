import type { MarkAnswer, MarkId, ScreenMark, SourceId, TaskId, Uri } from 'contracts';
import { Sequencer } from '../../../../base/common/async';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { mapObservable, ObservableValue, type IObservable } from '../../../../base/common/observable';
import { AnswerMark } from '../../../../platform/agentHost/common/agentHost';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IAgentChannel, IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { WorkspaceRecords } from '../../../services/records/browser/workspaceRecords';
import { IWorkspaceService } from '../../../services/workspace/common/workspace';
import {
  IScreenMarksService,
  RecordMarkAnswer,
  ScreenMarkRecords,
  ShowMarks,
  type ScreenMarkJob,
  type ScreenMarkJobStatus,
} from '../common/screenMarks';

const labelOfMarks = (marks: readonly ScreenMark[]): string => marks[0]?.group ?? marks[0]?.label ?? '짚은 곳';

/** 작업(job)마다 화면 표시를 보관하고 on / off / done(이력) 상태를 관리한다 */
class ScreenMarksService extends Disposable implements IScreenMarksService {
  private readonly records: WorkspaceRecords<typeof ScreenMarkRecords.schema>;
  readonly jobs: IObservable<readonly ScreenMarkJob[]>;
  readonly all: IObservable<readonly ScreenMark[]>;
  readonly excluded: IObservable<ReadonlySet<MarkId>>;
  readonly active = new ObservableValue<MarkId | null>(null);
  private readonly views = new Map<string, IObservable<readonly ScreenMark[]>>();
  private readonly saving = new Sequencer();

  constructor(
    private readonly workbench: IContractChannel,
    private readonly agent: IContractChannel,
    private readonly workspaces: IWorkspaceService,
  ) {
    super();
    this.records = this.register(new WorkspaceRecords(workbench, workspaces, ScreenMarkRecords, ({ jobId }) => jobId));
    this.jobs = this.records.all;
    this.all = mapObservable(this.records.all, (jobs) => jobs.filter((job) => job.status === 'on').flatMap((job) => job.marks));
    this.excluded = mapObservable(this.records.all, (jobs) => new Set(jobs.filter((job) => job.status === 'on').flatMap((job) => job.excluded)));

    this.register(workbench.on(ShowMarks, ({ taskId, marks, remove }) => this.applyMarks(taskId, marks, remove)));
  }

  of(uri: Uri | null, sourceId: SourceId | null): IObservable<readonly ScreenMark[]> {
    const key = uri ?? `source:${sourceId}`;
    let view = this.views.get(key);
    if (!view) {
      let last: readonly ScreenMark[] = [];
      // 다른 문서의 표시만 바뀌었으면 다시 그리지 않는다
      view = mapObservable(this.all, (all) => {
        const own = all.filter(({ target }) => (uri !== null && target.uri === uri) || (sourceId !== null && target.sourceId === sourceId));
        return own.length === last.length && own.every((mark, index) => mark === last[index]) ? last : (last = own);
      });
      this.views.set(key, view);
    }
    return view;
  }

  setActive(markId: MarkId | null): void {
    this.active.set(markId);
  }

  async setJobStatus(jobId: TaskId, status: ScreenMarkJobStatus): Promise<void> {
    const current = this.records.find(jobId);
    if (!current || current.status === status) return;
    const next: ScreenMarkJob = { ...current, status, updatedAt: Date.now() };
    if (status !== 'on') this.clearActiveIn(current);
    await this.commit([next]);
  }

  async removeJob(jobId: TaskId): Promise<void> {
    const current = this.records.find(jobId);
    if (!current) return;
    this.clearActiveIn(current);
    await this.saving.run('', async () => {
      if (this.workspaces.state.get().current) await this.records.remove(jobId);
      else this.records.all.set(this.records.all.get().filter((job) => job.jobId !== jobId));
    });
  }

  async answer(markIds: readonly MarkId[], action: MarkAnswer['action'], text: string | null = null): Promise<void> {
    const activeJobs = this.records.all.get().filter((job) => job.status === 'on');
    const chosen = activeJobs.flatMap((job) => job.marks).filter((mark) => mark.askable && markIds.includes(mark.markId));
    for (const taskId of new Set(chosen.map((mark) => mark.taskId))) {
      const answer: MarkAnswer = { markIds: chosen.filter((mark) => mark.taskId === taskId).map((mark) => mark.markId), action, text };
      // 막는 것은 본체다. 에이전트에게 못 전해도 뺀 자리는 지켜진다
      await this.workbench.call(RecordMarkAnswer, { taskId, answer });
      void this.agent.call(AnswerMark, { taskId, answer }).catch(onUnexpectedError);
    }
    if (action === 'comment' || chosen.length === 0) return;

    const now = Date.now();
    const changed: ScreenMarkJob[] = [];
    for (const job of activeJobs) {
      const ownIds = chosen.filter((mark) => mark.taskId === job.jobId).map((mark) => mark.markId);
      if (ownIds.length === 0) continue;
      const nextExcluded = new Set(job.excluded);
      for (const id of ownIds) {
        if (action === 'exclude') nextExcluded.add(id);
        else nextExcluded.delete(id);
      }
      changed.push({ ...job, excluded: [...nextExcluded], updatedAt: now });
    }
    await this.commit(changed);
  }

  clear(taskId: TaskId): void {
    void this.removeJob(taskId).catch(onUnexpectedError);
  }

  private applyMarks(taskId: TaskId, marks: readonly ScreenMark[], remove: readonly MarkId[]): void {
    const now = Date.now();
    const allJobs = this.records.all.get();
    const existing = allJobs.find((job) => job.jobId === taskId);
    const fresh = new Map(marks.map((mark) => [mark.markId, mark]));
    const gone = new Set(remove);
    const kept = (existing?.marks ?? []).flatMap((mark) => {
      const next = fresh.get(mark.markId) ?? mark;
      fresh.delete(mark.markId);
      return gone.has(mark.markId) ? [] : [next];
    });
    const nextMarks = [...kept, ...fresh.values()];

    // 이어서 새 작업이 표시를 시작하면 기존 켜진 작업들은 자동으로 끈다(삭제하지 않고 off 유지)
    const turnedOff = allJobs
      .filter((job) => job.jobId !== taskId && job.status === 'on')
      .map((job): ScreenMarkJob => {
        this.clearActiveIn(job);
        return { ...job, status: 'off', updatedAt: now };
      });

    if (nextMarks.length === 0) {
      if (turnedOff.length > 0) void this.commit(turnedOff).catch(onUnexpectedError);
      void this.removeJob(taskId).catch(onUnexpectedError);
      return;
    }

    const activeId = this.active.get();
    if (activeId && gone.has(activeId)) this.active.set(null);

    const markIds = new Set(nextMarks.map((mark) => mark.markId));
    const nextJob: ScreenMarkJob = {
      jobId: taskId,
      label: existing?.label || labelOfMarks(nextMarks),
      status: 'on',
      marks: nextMarks,
      excluded: (existing?.excluded ?? []).filter((id) => markIds.has(id)),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    void this.commit([...turnedOff, nextJob]).catch(onUnexpectedError);
  }

  private clearActiveIn(job: ScreenMarkJob): void {
    const activeId = this.active.get();
    if (activeId && job.marks.some((mark) => mark.markId === activeId)) this.active.set(null);
  }

  private async commit(changed: readonly ScreenMarkJob[]): Promise<void> {
    if (changed.length === 0) return;
    // 화면 반응이 즉시 일어나도록 메모리 상태를 먼저 합치고, 저장은 차례대로 수행한다
    this.records.merge(changed);
    if (!this.workspaces.state.get().current) return;
    await this.saving.run('', () => this.records.save(...changed));
  }
}

registerSingleton(IScreenMarksService, ScreenMarksService, [IWorkbenchChannel, IAgentChannel, IWorkspaceService]);
