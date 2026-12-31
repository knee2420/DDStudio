import { ImageId, Uri } from 'contracts';
import { z } from 'zod';
import { Sequencer } from '../../../../base/common/async';
import { Disposable } from '../../../../base/common/lifecycle';
import { parentOf } from '../../../../base/common/path';
import { IFileHostService } from '../../../../platform/files/node/fileService';
import { writeNew } from '../../../../platform/files/node/writeNew';
import { IImageHostService } from '../../../../platform/images/common/images';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../platform/storage/node/recordStore';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { IStagedImagesHostService, KeepStagedImages, ListStagedImages, StagedImagesChanged } from '../common/stagedImages';

const StagedImage = z.object({ uri: Uri, imageId: ImageId, document: Uri.nullable(), createdAt: z.number() });
type StagedImage = z.output<typeof StagedImage>;

/** 거절한 것은 잠깐 되살릴 수 있어 바로 버리지 않는다 */
const KEEP_FOR = 24 * 60 * 60 * 1000;

export class StagedImagesHostService extends Disposable implements IStagedImagesHostService {
  private readonly records;
  private readonly sequence = new Sequencer();

  constructor(
    private readonly channel: IWindowChannel,
    private readonly files: IFileHostService,
    private readonly images: IImageHostService,
    private readonly database: IDatabase,
    private readonly workspaces: IWorkspaceHostService,
  ) {
    super();
    this.records = new RecordStore(database.records.staged_images, StagedImage, workspaces, ({ uri }) => ({ id: this.idOf(uri), keys: { uri } }));
    files.setUpcomingReader(async (uri) => {
      const found = workspaces.current && (await this.records.get(this.idOf(uri)));
      return found ? images.read(found.imageId) : null;
    });
    this.register(channel.handle(ListStagedImages, async () => ({ uris: (await this.clean()).map(({ uri }) => uri) })));
    this.register(channel.handle(KeepStagedImages, ({ text }) => this.keep(text)));
  }

  private idOf(uri: Uri): string {
    return `${this.workspaces.require().id}:${uri}`;
  }

  stage({ imageId, document, name, bytes, folder }: Parameters<IStagedImagesHostService['stage']>[0]): Promise<Uri> {
    return this.sequence.run('stage', async () => {
      const staged = await this.records.list();
      const { uri, isNew } = await this.files.placeAttachment(document ?? '', name, bytes, folder, staged.map((image) => image.uri));
      if (!isNew) return uri;
      const same = staged.find((image) => image.imageId === imageId && parentOf(image.uri) === parentOf(uri));
      if (same) return same.uri;
      await this.records.put({ uri, imageId, document, createdAt: Date.now() });
      this.channel.notify(StagedImagesChanged, { uris: [...staged.map((image) => image.uri), uri] });
      return uri;
    });
  }

  async commitUri(uri: Uri): Promise<void> {
    const image = await this.records.get(this.idOf(uri));
    if (!image) return;
    await this.commitImage(image);
  }
  async discardUri(uri: Uri): Promise<void> {
    const image = await this.records.get(this.idOf(uri));
    // 승인을 기다리는 문서에도 넣었으면 그 문서를 정할 때까지 둔다
    if (!image || isUsed(image, await this.waitingText())) return;
    await this.records.remove({ ids: [this.idOf(uri)] });
  }

  private async commitImage(image: StagedImage): Promise<void> {
    const { files } = this.workspaces.require();
    const bytes = await this.images.read(image.imageId);
    await writeNew(files, image.uri, bytes);
    await this.records.remove({ ids: [this.idOf(image.uri)] });
  }

  private async keep(text: string): Promise<void> {
    for (const image of await this.records.list()) {
      if (!isUsed(image, text)) continue;
      await this.commitImage(image);
    }
  }

  private async waitingText(): Promise<string> {
    return JSON.stringify(await this.database.records.reviews.list({ workspaceId: this.workspaces.require().id }));
  }

  /** 오래됐고 승인을 기다리는 글에도 없는 것은 잊는다. 그림 자체는 앱의 보관 폴더에 남는다 */
  private async clean(): Promise<StagedImage[]> {
    const staged = await this.records.list();
    if (staged.length === 0) return staged;
    const waiting = await this.waitingText();
    const old = staged.filter((image) => image.document !== null && Date.now() - image.createdAt > KEEP_FOR && !isUsed(image, waiting));
    if (old.length > 0) await this.records.remove({ ids: old.map(({ uri }) => this.idOf(uri)) });
    return staged.filter((image) => !old.includes(image));
  }
}
registerSingleton(IStagedImagesHostService, StagedImagesHostService, [IWindowChannel, IFileHostService, IImageHostService, IDatabase, IWorkspaceHostService]);

const isUsed = ({ uri }: StagedImage, text: string): boolean => text.includes(uri) || text.includes(encodeURI(uri));

/** 앱을 켤 때부터 그림을 보여 줄 수 있어야 한다 */
class StagedImagesHost {
  constructor(..._services: unknown[]) {}
}
hostContributions.register('stagedImages', StagedImagesHost, [IStagedImagesHostService]);
