import type { MarkAnswer, MarkId, ScreenMark, TaskId } from 'contracts';
import { Disposable } from '../../../../base/common/lifecycle';
import { ITaskHostService } from '../../../../platform/agentTasks/common/agentTasks';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { RecordMarkAnswer, ShowMarks } from '../common/screenMarks';

export const IScreenMarkHost = createServiceIdentifier<IScreenMarkHost>('screenMarkHost');
export interface IScreenMarkHost {
  /** 표시를 보이고, 그사이의 답을 준다 */
  show(taskId: TaskId, marks: readonly ScreenMark[], remove: readonly MarkId[]): MarkAnswer[];
}

/** 일마다 지금 보이는 표시와, 아직 에이전트가 못 받은 답 */
class ScreenMarkHost extends Disposable implements IScreenMarkHost {
  private readonly tasks = new Map<TaskId, { marks: Map<MarkId, ScreenMark>; answers: MarkAnswer[] }>();

  constructor(
    private readonly channel: IWindowChannel,
    tasks: ITaskHostService,
  ) {
    super();
    this.register(
      channel.handle(RecordMarkAnswer, async ({ taskId, answer }) => {
        tasks.requireRunning(taskId);
        const own = this.of(taskId);
        const targets = answer.markIds.flatMap((id) => own.marks.get(id)?.target ?? []);
        own.answers.push(answer);
        if (answer.action === 'comment') return;
        const keys = new Set(targets.map((target) => JSON.stringify(target)));
        await tasks.update(taskId, (state) => {
          const others = state.excluded.filter((target) => !keys.has(JSON.stringify(target)));
          return { ...state, excluded: answer.action === 'exclude' ? [...others, ...targets] : others };
        });
      }),
    );
    this.register(tasks.onDidEnd(({ taskId }) => this.tasks.delete(taskId)));
  }

  show(taskId: TaskId, marks: readonly ScreenMark[], remove: readonly MarkId[]): MarkAnswer[] {
    const own = this.of(taskId);
    for (const id of remove) own.marks.delete(id);
    for (const mark of marks) own.marks.set(mark.markId, mark);
    if (marks.length > 0 || remove.length > 0) this.channel.notify(ShowMarks, { taskId, marks: [...marks], remove: [...remove] });
    return own.answers.splice(0);
  }
  private of(taskId: TaskId) {
    let own = this.tasks.get(taskId);
    if (!own) this.tasks.set(taskId, (own = { marks: new Map(), answers: [] }));
    return own;
  }
}
registerSingleton(IScreenMarkHost, ScreenMarkHost, [IWindowChannel, ITaskHostService]);
