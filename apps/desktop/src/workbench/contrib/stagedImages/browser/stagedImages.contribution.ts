import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { IDocumentIndex } from '../../../services/files/common/documentIndex';
import { IWorkspaceService } from '../../../services/workspace/common/workspace';
import { IReviewService } from '../../review/common/review';
import { KeepStagedImages, ListStagedImages, StagedImagesChanged } from '../common/stagedImages';

/** 승인하기 전의 그림을 있는 것처럼 보이고, 승인하면 문서보다 먼저 작업 폴더에 넣는다 */
export class StagedImages extends Disposable {
  private readonly uris = new Set<string>();

  constructor(
    private readonly channel: IContractChannel,
    private readonly index: IDocumentIndex,
    workspaces: IWorkspaceService,
    reviews: IReviewService,
  ) {
    super();
    this.register(channel.on(StagedImagesChanged, ({ uris }) => this.use(uris)));
    this.register(
      workspaces.onDidOpen(() => {
        this.uris.clear();
        void this.load().catch(onUnexpectedError);
      }),
    );
    if (workspaces.state.get().current) void this.load().catch(onUnexpectedError);
    this.register(
      reviews.onWillKeep(async (_uri, text) => {
        if (this.uris.size > 0) await channel.call(KeepStagedImages, { text });
      }),
    );
  }

  private async load(): Promise<void> {
    this.use((await this.channel.call(ListStagedImages, {})).uris);
  }
  private use(uris: readonly string[]): void {
    for (const uri of uris) this.uris.add(uri);
    this.index.expect(uris);
  }
}
windowContributions.register('stagedImages', StagedImages, [IWorkbenchChannel, IDocumentIndex, IWorkspaceService, IReviewService]);
