import { createId } from '../../../../../base/common/ids';
import { Disposable } from '../../../../../base/common/lifecycle';
import { hostContributions } from '../../../../../platform/instantiation/common/contributions';
import { registerSingleton } from '../../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../../platform/ipc/common/channels';
import { Replies } from '../../../../../platform/ipc/common/replies';
import { AnswerFiles, ChangeFiles, IAgentFilesHostService, type FileChangeResult, type FileChanges } from '../../common/agent/agentFiles';

/** 큰 폴더는 옮기고 링크를 고치는 데 오래 걸린다 */
const TIMEOUT = 120_000;

class AgentFilesHostService extends Disposable implements IAgentFilesHostService {
  private readonly replies = new Replies<FileChangeResult>();

  constructor(private readonly channel: IWindowChannel) {
    super();
    this.register(
      channel.handle(AnswerFiles, ({ requestId, result, error }) => {
        if (result) this.replies.resolve(requestId, result);
        else this.replies.reject(requestId, error ?? new AppError('io_error', '화면이 결과를 돌려주지 않았습니다'));
      }),
    );
  }

  change(change: FileChanges, signal: AbortSignal): Promise<FileChangeResult> {
    const requestId = createId('files');
    return this.replies.ask(requestId, () => this.channel.notify(ChangeFiles, { requestId, change }), TIMEOUT, signal);
  }
}
registerSingleton(IAgentFilesHostService, AgentFilesHostService, [IWindowChannel]);

class AgentFilesHost {
  constructor(..._services: unknown[]) {}
}
hostContributions.register('agentFiles', AgentFilesHost, [IAgentFilesHostService]);
