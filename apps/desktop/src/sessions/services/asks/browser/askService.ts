import type { Answer, Ask, AskId, CallId } from 'contracts';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { mapObservable, ObservableValue } from '../../../../base/common/observable';
import { RequestApproval } from '../../../../platform/agentHost/common/agentHost';
import { AnswerAsk, TaskEnded } from '../../../../platform/agentTasks/common/agentTasks';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IAgentChannel, IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { ITaskViewService } from '../../tasks/common/tasks';
import { IAskService } from '../common/asks';

interface PendingAsk {
  ask: Ask;
  /** workbench 본체가 물었으면 그 줄 */
  callId: CallId | null;
  /** agent 본체가 물었으면 답을 돌려줄 곳 */
  reply: ((answer: Answer) => void) | null;
}

class AskService extends Disposable implements IAskService {
  private readonly asks = new ObservableValue<ReadonlyMap<AskId, PendingAsk>>(new Map());
  readonly pending = mapObservable(this.asks, (asks) => [...asks.values()].map(({ ask }) => ask));

  constructor(
    private readonly workbench: IContractChannel,
    agent: IContractChannel,
    tasks: ITaskViewService,
  ) {
    super();
    this.register(
      tasks.onDidAct(({ callId, status, ask }) => {
        const waiting = status === 'asking' ? ask : null;
        // 한 줄이 여럿을 차례로 물을 수 있다
        this.drop((each) => each.callId === callId && each.ask.askId !== waiting?.askId);
        if (waiting && !this.asks.get().has(waiting.askId)) this.add({ ask: waiting, callId, reply: null });
      }),
    );
    this.register(this.workbench.on(TaskEnded, ({ taskId }) => this.drop(({ ask }) => ask.taskId === taskId)));
    this.register(
      agent.handle(
        RequestApproval,
        ({ ask }, { signal }) =>
          new Promise((resolve, reject) => {
            this.add({ ask, callId: null, reply: (answer) => resolve({ answer }) });
            signal.addEventListener('abort', () => {
              this.drop((each) => each.ask.askId === ask.askId);
              reject(new AppError('cancelled', '물음을 거두었습니다'));
            });
          }),
      ),
    );
  }

  private add(asked: PendingAsk): void {
    this.asks.update((asks) => new Map(asks).set(asked.ask.askId, asked));
  }
  private drop(test: (asked: PendingAsk) => boolean): void {
    const asks = this.asks.get();
    if ([...asks.values()].some(test)) this.asks.set(new Map([...asks].filter(([, asked]) => !test(asked))));
  }

  async answer(answer: Answer): Promise<void> {
    const asked = this.asks.get().get(answer.askId);
    if (!asked) throw new AppError('not_found', '이미 답한 물음입니다');
    if (asked.reply) {
      asked.reply(answer);
      // 답은 이미 갔다. 기록을 남기지 못해도 일은 이어진다
      await this.workbench.call(AnswerAsk, { answer, ask: asked.ask }).catch(onUnexpectedError);
    } else await this.workbench.call(AnswerAsk, { answer });
    this.drop(({ ask }) => ask.askId === answer.askId);
  }
}
registerSingleton(IAskService, AskService, [IWorkbenchChannel, IAgentChannel, ITaskViewService]);
