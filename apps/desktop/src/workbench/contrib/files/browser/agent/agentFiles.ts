import type { Uri } from 'contracts';
import { onUnexpectedError } from '../../../../../base/common/event';
import { Disposable } from '../../../../../base/common/lifecycle';
import { windowContributions } from '../../../../../platform/instantiation/common/contributions';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { IWorkbenchChannel } from '../../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../../platform/ipc/common/ipc';
import { IFileService } from '../../../../services/files/common/fileService';
import { AnswerFiles, ChangeFiles, type FileChangeResult, type FileChanges } from '../../common/agent/agentFiles';

const NOTHING: FileChangeResult = { links: 0, documents: 0, failed: [] };

/** 에이전트가 시킨 파일 일을 사람이 할 때와 같은 곳에서 한다 */
export class AgentFiles extends Disposable {
  constructor(
    channel: IContractChannel,
    private readonly files: IFileService,
  ) {
    super();
    this.register(
      channel.on(ChangeFiles, ({ requestId, change }) => {
        void this.change(change)
          .then(
            (result) => channel.call(AnswerFiles, { requestId, result }),
            (error: unknown) => channel.call(AnswerFiles, { requestId, error: AppError.from(error).toShape() }),
          )
          .catch(onUnexpectedError);
      }),
    );
  }

  private async change(change: FileChanges): Promise<FileChangeResult> {
    if (change.kind === 'move') {
      const { links, documents, failed } = await this.files.moveAll(change.moves);
      return { links, documents, failed: [...failed] };
    }
    if (change.kind === 'copy') {
      await this.files.copy(change.from, change.to);
      return NOTHING;
    }
    // 하나를 못 보내도 이미 보낸 것은 열린 탭과 맞아야 한다
    const failed: Uri[] = [];
    let reason: unknown;
    for (const uri of change.uris) {
      try {
        await this.files.trash([uri]);
      } catch (error) {
        failed.push(uri);
        reason = error;
      }
    }
    if (failed.length === change.uris.length) throw reason;
    return { ...NOTHING, failed };
  }
}
windowContributions.register('agentFiles', AgentFiles, [IWorkbenchChannel, IFileService]);
