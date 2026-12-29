import { registerSingleton } from '../../instantiation/common/extensions';
import { IWorkbenchChannel } from '../../ipc/common/channels';
import type { IContractChannel } from '../../ipc/common/ipc';
import { AskModel, IQuickAskService } from '../common/quickAsk';

/** 답이 이보다 늦으면 그만둔다 */
const TIMEOUT = 120_000;

class QuickAskService implements IQuickAskService {
  constructor(private readonly channel: IContractChannel) {}
  async ask(question: Parameters<IQuickAskService['ask']>[0], signal?: AbortSignal): Promise<string> {
    return (await this.channel.call(AskModel, question, { signal, timeoutMs: TIMEOUT })).text;
  }
}
registerSingleton(IQuickAskService, QuickAskService, [IWorkbenchChannel]);
