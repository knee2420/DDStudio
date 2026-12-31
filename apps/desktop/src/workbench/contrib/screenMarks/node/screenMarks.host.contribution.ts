import { MarkAnswer, MarkId, ScreenMark, type TaskId } from 'contracts';
import { z } from 'zod';
import { Disposable } from '../../../../base/common/lifecycle';
import { ITaskHostService } from '../../../../platform/agentTasks/common/agentTasks';
import { registerAgentTool } from '../../../../platform/agentTasks/common/agentTool';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../platform/storage/node/recordStore';
import { serveRecords } from '../../../../platform/storage/node/serveRecords';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { requireSource } from '../../sources/common/sourceAccess';
import { RecordMarkAnswer, ScreenMarkJob, ScreenMarkRecords, ShowMarks } from '../common/screenMarks';

const IScreenMarkHost = createServiceIdentifier<ScreenMarkHost>('screenMarkHost');
/** 일마다 지금 보이는 표시와, 아직 에이전트가 못 받은 답 */
class ScreenMarkHost extends Disposable {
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

  /** 표시를 보이고, 그사이의 답을 준다 */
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

class ScreenMarksStart extends Disposable {
  constructor(
    _marks: ScreenMarkHost,
    channel: IWindowChannel,
    database: IDatabase,
    workspaces: IWorkspaceHostService,
  ) {
    super();
    const store = new RecordStore(database.records.screen_marks, ScreenMarkJob, workspaces, ({ jobId }) => ({ id: jobId, keys: {} }));
    this.register(serveRecords(channel, ScreenMarkRecords, store, { idOf: ({ jobId }) => jobId, require: () => undefined, written: (record) => record }));
  }
}
hostContributions.register('screenMarks', ScreenMarksStart, [IScreenMarkHost, IWindowChannel, IDatabase, IWorkspaceHostService]);

registerAgentTool({
  id: 'document.mark',
  title: '문서와 원문 위에 짚기',
  description: '훑는 곳, 바꿀 곳, 애매한 곳, 근거 같은 것을 화면에 바로 짚는다. 말로 설명하기 전에 먼저 짚는다. 사람을 기다리지 않으며, 그사이 사람이 뺀 것과 한마디는 answers로 온다. 마크를 남기려면 marks.add를 쓴다',
  input: { marks: z.array(ScreenMark.omit({ taskId: true, agentId: true })).max(500), remove: z.array(MarkId).default([]) },
  output: { answers: z.array(MarkAnswer) },
  access: 'read',
  quiet: true,
  say: { doing: '짚는 중', done: '짚음' },
  async run(accessor, { marks, remove }, call) {
    for (const { target } of marks) {
      if (target.sourceId !== null) await requireSource(accessor, call, target);
      else if (target.uri !== null) call.scope.requireRead(target.uri);
      else throw new AppError('invalid', '어디에 짚을지 없습니다');
    }
    return { answers: accessor.get(IScreenMarkHost).show(call.taskId, marks.map((mark) => ({ ...mark, taskId: call.taskId, agentId: call.agentId })), remove) };
  },
});
