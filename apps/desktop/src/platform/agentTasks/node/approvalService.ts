import { Answer, Ask, type AskId, type TaskId } from 'contracts';
import { z } from 'zod';
import { Deferred } from '../../../base/common/async';
import { Disposable } from '../../../base/common/lifecycle';
import { registerSingleton } from '../../instantiation/common/extensions';
import { AppError } from '../../ipc/common/appError';
import { IWindowChannel } from '../../ipc/common/channels';
import { IDatabase } from '../../storage/common/storage';
import { RecordStore } from '../../storage/node/recordStore';
import { IWorkspaceHostService } from '../../workspaces/common/workspaces';
import { AnswerAsk, GRANT, IApprovalHostService } from '../common/agentTasks';

const AskRecord = z.object({
  ask: Ask,
  /** 무엇의 허락인지. `web.search` */
  subject: z.string().nullable(),
  answer: Answer.nullable(),
});

/** 묻고 답한 것. 「늘」이면 다음부터 묻지 않는 근거가 된다 */
class ApprovalHostService extends Disposable implements IApprovalHostService {
  private readonly records;
  private readonly waiting = new Map<AskId, { answer: Deferred<Answer>; ask: Ask; subject: string | null }>();

  constructor(channel: IWindowChannel, database: IDatabase, workspaces: IWorkspaceHostService) {
    super();
    this.records = new RecordStore(database.records.asks, AskRecord, workspaces, ({ ask, answer }) => ({ id: ask.askId, keys: { task_id: ask.taskId, kind: answer?.choiceIds.includes(GRANT.always) ? 'always' : ask.kind } }));
    this.register(
      channel.handle(AnswerAsk, async ({ answer, ask }) => {
        const found = this.waiting.get(answer.askId);
        if (!found && !ask) throw new AppError('not_found', '이미 답했거나 끝난 물음입니다');
        await this.records.put({ ask: found?.ask ?? ask!, subject: found?.subject ?? null, answer });
        this.waiting.delete(answer.askId);
        found?.answer.resolve(answer);
      }),
    );
  }

  async waitFor(ask: Ask, subject: string | null, signal: AbortSignal): Promise<Answer> {
    if (signal.aborted) throw new AppError('cancelled', '취소했습니다');
    const answer = new Deferred<Answer>();
    this.waiting.set(ask.askId, { answer, ask, subject });
    const stop = () => answer.reject(new AppError('cancelled', '취소했습니다'));
    signal.addEventListener('abort', stop, { once: true });
    try {
      return await answer.promise;
    } finally {
      signal.removeEventListener('abort', stop);
      this.waiting.delete(ask.askId);
    }
  }
  async isGranted(taskId: TaskId, subject: string): Promise<boolean> {
    if ((await this.alwaysGranted()).includes(subject)) return true;
    return (await this.records.list({ keys: { task_id: taskId, kind: 'permission' } })).some((record) => record.subject === subject && record.answer?.choiceIds.includes(GRANT.task));
  }
  async alwaysGranted(): Promise<string[]> {
    return (await this.records.list({ keys: { kind: 'always' } })).flatMap(({ subject }) => subject ?? []);
  }
}
registerSingleton(IApprovalHostService, ApprovalHostService, [IWindowChannel, IDatabase, IWorkspaceHostService]);
