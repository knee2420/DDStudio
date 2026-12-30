import type { ReviewSummary, TaskId, Uri } from 'contracts';
import { Debouncer, Sequencer } from '../../../../base/common/async';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { ObservableValue, type IObservable } from '../../../../base/common/observable';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { IReviewService } from '../../../../workbench/contrib/review/common/review';
import { WorkspaceRecords } from '../../../../workbench/services/records/browser/workspaceRecords';
import { IWorkspaceService } from '../../../../workbench/services/workspace/common/workspace';
import { addDecision, IJobOutcomes, ListPendingEdits, mergeReviews, OutcomeRecords, type JobOutcome, type PendingEdits } from '../common/jobOutcomes';

class JobOutcomes extends Disposable implements IJobOutcomes {
  private readonly records: WorkspaceRecords<typeof OutcomeRecords.schema>;
  readonly pending = new ObservableValue<readonly PendingEdits[]>([]);
  private readonly saving = new Sequencer();
  private turn = 0;
  private readonly reading = this.register(new Debouncer(200));

  constructor(
    private readonly channel: IContractChannel,
    private readonly workspaces: IWorkspaceService,
    reviews: IReviewService,
  ) {
    super();
    this.records = this.register(new WorkspaceRecords(channel, workspaces, OutcomeRecords, ({ jobId }) => jobId));
    this.register(
      reviews.onDidDecide(({ taskId, ...decision }) => {
        void this.change(taskId, (outcome) => ({ ...outcome, reviews: addDecision(outcome.reviews, decision), untold: addDecision(outcome.untold, decision) })).catch(onUnexpectedError);
      }),
    );
    const read = () => this.reading.schedule(async () => void (await this.readPending()));
    this.register(reviews.onDidChange(read));
    this.register(reviews.counts.onDidChange(read));
    this.register(workspaces.onDidOpen(() => {
      this.pending.set([]);
      read();
    }));
    if (workspaces.state.get().current) read();
  }
  get all(): IObservable<readonly JobOutcome[]> {
    return this.records.all;
  }
  async readPending(): Promise<readonly PendingEdits[]> {
    if (!this.workspaces.state.get().current) return [];
    const mine = (this.turn += 1);
    const { pending } = await this.channel.call(ListPendingEdits, {});
    // 나중에 물은 답이 먼저 왔으면 그것이 새것이다
    if (mine === this.turn) this.pending.set(pending);
    return pending;
  }
  setApplied(jobId: TaskId, uri: Uri, isApplied: boolean, text: string): Promise<void> {
    const told: ReviewSummary = { uri, kept: isApplied ? 1 : 0, reverted: isApplied ? 0 : 1, revertedTexts: isApplied ? [] : [text] };
    return this.change(jobId, (outcome) => ({ ...outcome, direct: { uri, isApplied, text }, untold: [...outcome.untold.filter((each) => each.uri !== uri), told] }));
  }
  take(jobIds: readonly TaskId[]): Promise<ReviewSummary[]> {
    return this.saving.run('', async () => {
      const own = this.records.all.get().filter(({ jobId, untold }) => untold.length > 0 && jobIds.includes(jobId));
      await this.records.save(...own.map((outcome) => ({ ...outcome, untold: [] })));
      return mergeReviews(own.flatMap(({ untold }) => untold));
    });
  }
  /** 잇따라 정해도 앞의 것을 덮지 않게 차례로 적는다 */
  private change(jobId: TaskId, next: (outcome: JobOutcome) => JobOutcome): Promise<void> {
    return this.saving.run('', () => this.records.save(next(this.records.find(jobId) ?? { jobId, reviews: [], direct: null, untold: [] })));
  }
}
registerSingleton(IJobOutcomes, JobOutcomes, [IWorkbenchChannel, IWorkspaceService, IReviewService]);
