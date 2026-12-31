import type { FileChange, FileEntry, Uri } from 'contracts';
import { Emitter, onUnexpectedError } from '../../../../base/common/event';
import { Disposable, toDisposable, type IDisposable } from '../../../../base/common/lifecycle';
import { CopyFile, CreateFolder, ImportFile, ListFileTimes, FilesChanged, FindFile, ListFiles, MoveFiles, ReadFile, ReadFileBytes, SaveAttachment, TrashFile, WriteFile } from '../../../../platform/files/common/files';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { AttachmentFolderSetting, AttachmentSetting, resolveAttachmentFolder } from '../common/attachments';
import { IFileService, type FileMove, type MoveEffects, type MoveParticipant } from '../common/fileService';

class FileService extends Disposable implements IFileService {
  private readonly changed = this.register(new Emitter<readonly FileChange[]>());
  readonly onDidChange = this.changed.event;
  private readonly moved = this.register(new Emitter<FileMove>());
  readonly onDidMove = this.moved.event;
  private readonly trashed = this.register(new Emitter<readonly Uri[]>());
  readonly onDidTrash = this.trashed.event;
  private readonly participants = new Set<(uris: readonly Uri[]) => Promise<void>>();
  private readonly moving = new Set<MoveParticipant>();

  constructor(
    private readonly channel: IContractChannel,
    private readonly settings: ISettingsService,
  ) {
    super();
    this.register(channel.on(FilesChanged, ({ changes }) => this.changed.fire(changes)));
  }

  onWillTouch(participant: (uris: readonly Uri[]) => Promise<void>): IDisposable {
    this.participants.add(participant);
    return toDisposable(() => this.participants.delete(participant));
  }

  onWillMove(participant: MoveParticipant): IDisposable {
    this.moving.add(participant);
    return toDisposable(() => this.moving.delete(participant));
  }

  async list(uri: Uri, { recursive = false }: { recursive?: boolean } = {}): Promise<FileEntry[]> {
    return (await this.channel.call(ListFiles, { uri, recursive })).entries;
  }
  async find(uri: Uri): Promise<FileEntry | null> {
    return (await this.channel.call(FindFile, { uri })).entry;
  }
  read(uri: Uri): Promise<{ content: string; version: string }> {
    return this.channel.call(ReadFile, { uri });
  }
  readBytes(from: { uri: Uri } | { sourceId: string }): Promise<{ bytes: Uint8Array; version: string }> {
    return this.channel.call(ReadFileBytes, from);
  }
  write(uri: Uri, content: string, version: string | null): Promise<{ version: string }> {
    return this.channel.call(WriteFile, { uri, content, version });
  }
  async saveAttachment(document: Uri, name: string, bytes: Uint8Array): Promise<Uri> {
    const folder = resolveAttachmentFolder(
      this.settings.observe(AttachmentSetting).get(),
      this.settings.observe(AttachmentFolderSetting).get(),
    );
    return (await this.channel.call(SaveAttachment, { document, name, bytes, folder })).uri;
  }
  async times(uri: Uri): Promise<ReadonlyMap<Uri, { modifiedAt: number; createdAt: number }>> {
    return new Map((await this.channel.call(ListFileTimes, { uri })).times.map((time) => [time.uri, time]));
  }
  async copy(from: Uri, to: Uri): Promise<void> {
    // 쓰던 글까지 담기게 먼저 저장한다
    await this.prepare([from]);
    await this.channel.call(CopyFile, { from, to });
  }
  async importFile(folder: Uri, name: string, bytes: Uint8Array): Promise<Uri> {
    return (await this.channel.call(ImportFile, { folder, name, bytes })).uri;
  }
  async createFolder(uri: Uri): Promise<void> {
    await this.channel.call(CreateFolder, { uri });
  }
  async move(from: Uri, to: Uri): Promise<void> {
    await this.moveAll([{ from, to }]);
  }
  async moveAll(all: readonly FileMove[]): Promise<MoveEffects> {
    const effects = { links: 0, documents: 0, failed: [] as Uri[] };
    // 폴더와 그 안의 파일을 함께 골랐으면 폴더만 옮긴다
    const moves = all.filter(({ from, to }) => from !== to && !all.some((other) => from.startsWith(`${other.from}/`)));
    if (moves.length === 0) return effects;
    await this.prepare(moves.map(({ from }) => from));
    const after: (() => Promise<MoveEffects | void>)[] = [];
    for (const participant of this.moving) {
      const finish = await participant(moves).catch(onUnexpectedError);
      if (finish) after.push(finish);
    }
    await this.channel.call(MoveFiles, { moves });
    for (const move of moves) this.moved.fire(move);
    for (const finish of after) {
      const done = await finish().catch(onUnexpectedError);
      if (!done) continue;
      effects.links += done.links;
      effects.documents += done.documents;
      effects.failed.push(...done.failed);
    }
    return effects;
  }
  async trash(uris: readonly Uri[]): Promise<void> {
    await this.prepare(uris);
    await this.channel.call(TrashFile, { uris: [...uris] });
    this.trashed.fire(uris);
  }

  private async prepare(uris: readonly Uri[]): Promise<void> {
    for (const participant of this.participants) await participant(uris);
  }
}
registerSingleton(IFileService, FileService, [IWorkbenchChannel, ISettingsService]);
