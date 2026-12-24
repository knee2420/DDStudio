import { onUnexpectedError } from '../../../base/common/event';
import { Disposable, toDisposable, type IDisposable } from '../../../base/common/lifecycle';
import { registerSingleton } from '../../instantiation/common/extensions';
import { IWorkbenchChannel } from '../../ipc/common/channels';
import type { IContractChannel } from '../../ipc/common/ipc';
import { AnswerClosing, ILifecycleService, WindowClosing } from '../common/lifecycle';

class LifecycleService extends Disposable implements ILifecycleService {
  private readonly participants = new Set<() => boolean | Promise<boolean>>();

  constructor(channel: IContractChannel) {
    super();
    this.register(
      channel.on(WindowClosing, () => {
        void this.ask().then((close) => channel.call(AnswerClosing, { close })).catch(onUnexpectedError);
      }),
    );
  }

  onWillClose(participant: () => boolean | Promise<boolean>): IDisposable {
    this.participants.add(participant);
    return toDisposable(() => this.participants.delete(participant));
  }

  private async ask(): Promise<boolean> {
    for (const participant of this.participants) if (!(await participant())) return false;
    return true;
  }
}
registerSingleton(ILifecycleService, LifecycleService, [IWorkbenchChannel]);
