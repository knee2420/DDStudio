import type { MarkAnswer, MarkId, ScreenMark, SourceId, TaskId, Uri } from 'contracts';
import { Disposable } from '../../../../base/common/lifecycle';
import { mapObservable, ObservableValue, type IObservable } from '../../../../base/common/observable';
import { onUnexpectedError } from '../../../../base/common/event';
import { AnswerMark } from '../../../../platform/agentHost/common/agentHost';
import { TaskEnded } from '../../../../platform/agentTasks/common/agentTasks';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IAgentChannel, IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { IScreenMarksService, RecordMarkAnswer, ShowMarks } from '../common/screenMarks';

/** state.screenMark. 일이 끝나면 지운다. 남기는 것은 마킹이 맡는다 */
class ScreenMarksService extends Disposable implements IScreenMarksService {
  readonly all = new ObservableValue<readonly ScreenMark[]>([]);
  readonly excluded = new ObservableValue<ReadonlySet<MarkId>>(new Set());
  readonly active = new ObservableValue<MarkId | null>(null);
  private readonly views = new Map<string, IObservable<readonly ScreenMark[]>>();

  constructor(
    private readonly workbench: IContractChannel,
    private readonly agent: IContractChannel,
  ) {
    super();
    this.register(
      workbench.on(ShowMarks, ({ marks, remove }) => {
        const fresh = new Map(marks.map((mark) => [mark.markId, mark]));
        const gone = new Set(remove);
        const kept = this.all.get().flatMap((mark) => {
          const next = fresh.get(mark.markId) ?? mark;
          fresh.delete(mark.markId);
          return gone.has(mark.markId) ? [] : [next];
        });
        this.all.set([...kept, ...fresh.values()]);
      }),
    );
    this.register(workbench.on(TaskEnded, ({ taskId }) => this.clear(taskId)));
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
  async answer(markIds: readonly MarkId[], action: MarkAnswer['action'], text: string | null = null): Promise<void> {
    const chosen = this.all.get().filter((mark) => mark.askable && markIds.includes(mark.markId));
    for (const taskId of new Set(chosen.map((mark) => mark.taskId))) {
      const answer: MarkAnswer = { markIds: chosen.filter((mark) => mark.taskId === taskId).map((mark) => mark.markId), action, text };
      // 막는 것은 본체다. 에이전트에게 못 전해도 뺀 자리는 지켜진다
      await this.workbench.call(RecordMarkAnswer, { taskId, answer });
      void this.agent.call(AnswerMark, { taskId, answer }).catch(onUnexpectedError);
    }
    if (action === 'comment') return;
    const next = new Set(this.excluded.get());
    for (const mark of chosen) {
      if (action === 'exclude') next.add(mark.markId);
      else next.delete(mark.markId);
    }
    this.excluded.set(next);
  }
  clear(taskId: TaskId): void {
    const gone = new Set(this.all.get().flatMap((mark) => (mark.taskId === taskId ? [mark.markId] : [])));
    if (gone.size === 0) return;
    this.all.set(this.all.get().filter((mark) => !gone.has(mark.markId)));
    this.excluded.set(new Set([...this.excluded.get()].filter((id) => !gone.has(id))));
    if (gone.has(this.active.get() ?? '')) this.active.set(null);
  }
}
registerSingleton(IScreenMarksService, ScreenMarksService, [IWorkbenchChannel, IAgentChannel]);
