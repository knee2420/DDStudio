import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ErrorShape, ImageId, Uri } from 'contracts';
import { Sequencer } from '../../../../../base/common/async';
import { createId } from '../../../../../base/common/ids';
import { Disposable } from '../../../../../base/common/lifecycle';
import { joinPath, parentOf } from '../../../../../base/common/path';
import { IEnvironmentService } from '../../../../../platform/environment/common/environment';
import { withFileErrors } from '../../../../../platform/files/node/fileErrors';
import { IFileHostService } from '../../../../../platform/files/node/fileService';
import { writeNew } from '../../../../../platform/files/node/writeNew';
import { hostContributions } from '../../../../../platform/instantiation/common/contributions';
import { registerSingleton } from '../../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../../platform/ipc/common/channels';
import { IDatabase } from '../../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../../platform/storage/node/recordStore';
import { IWorkspaceHostService } from '../../../../../platform/workspaces/common/workspaces';
import { IAgentFilesHostService } from '../../../files/common/agent/agentFiles';
import { IStagedImagesHostService } from '../../../stagedImages/common/stagedImages';
import { ApprovePendingFile, IPendingFilesHostService, ListPendingFiles, PendingFileItem, PendingFilesChanged, RejectPendingFile, urisOf } from '../../common/pendingFiles';

function splitName(name: string): [stem: string, ext: string] {
  const dot = name.lastIndexOf('.');
  return dot <= 0 ? [name, ''] : [name.slice(0, dot), name.slice(dot)];
}

/** 작업 폴더에 넣거나 버리기 전에 승인을 기다리는 것. 거절하면 작업 폴더는 처음부터 바뀐 적이 없다 */
export class PendingFilesHostService extends Disposable implements IPendingFilesHostService {
  private readonly records;
  private readonly sequence = new Sequencer();

  constructor(
    private readonly channel: IWindowChannel,
    private readonly environment: IEnvironmentService,
    private readonly files: IFileHostService,
    private readonly stagedImages: IStagedImagesHostService,
    private readonly agentFiles: IAgentFilesHostService,
    database: IDatabase,
    private readonly workspaces: IWorkspaceHostService,
  ) {
    super();
    this.records = new RecordStore(database.records.pending_changes, PendingFileItem, workspaces, ({ id, uri }) => ({ id: this.recordId(id), keys: { uri } }));
    this.register(channel.handle(ListPendingFiles, async () => ({ items: await this.list() })));
    this.register(channel.handle(ApprovePendingFile, ({ id }) => this.decide(id, (item) => this.apply(item))));
    this.register(channel.handle(RejectPendingFile, ({ id }) => this.decide(id, (item) => this.discard(item))));
  }

  stageImage(uri: Uri, imageId: ImageId): Promise<void> {
    return this.sequence.run('change', async () => {
      if ((await this.list()).some((item) => item.kind === 'saveImage' && item.uri === uri)) return;
      await this.add({ ...this.newItem(uri), kind: 'saveImage', imageId });
    });
  }

  stageTrash(uris: readonly Uri[]): Promise<void> {
    return this.sequence.run('change', async () => {
      const waiting = new Set((await this.list()).flatMap((item) => (item.kind === 'trash' ? urisOf(item) : [])));
      const targets = await Promise.all(uris.filter((uri) => !waiting.has(uri)).map(async (uri) => ({ uri, stamp: await this.stampOf(uri) })));
      if (targets.length > 0) await this.add({ ...this.newItem(targets[0]!.uri), kind: 'trash', targets });
    });
  }

  stageFile({ folder, name, bytes }: Parameters<IPendingFilesHostService['stageFile']>[0]): Promise<Uri> {
    return this.sequence.run('change', async () => {
      const uri = await this.reserve(folder, name);
      const item = this.newItem(uri);
      await mkdir(this.stagingRoot, { recursive: true });
      const stagingPath = join(this.stagingRoot, `${item.id}.bin`);
      await writeFile(stagingPath, bytes);
      await this.add({ ...item, kind: 'writeFile', stagingPath });
      return uri;
    });
  }

  stageBundle({ folder, title, files }: Parameters<IPendingFilesHostService['stageBundle']>[0]): Promise<{ folder: Uri; uris: Uri[] }> {
    return this.sequence.run('change', async () => {
      const to = title ? await this.reserve(folder, title, true) : folder;
      const uris: Uri[] = [];
      for (const { path } of files) {
        const uri = joinPath(to, path);
        uris.push(title ? uri : await this.reserve(parentOf(uri), uri.slice(uri.lastIndexOf('/') + 1), false, uris));
      }
      const item = this.newItem(title ? to : uris[0]!);
      const stagingDir = join(this.stagingRoot, item.id);
      await mkdir(stagingDir, { recursive: true });
      for (const [index, { bytes }] of files.entries()) await writeFile(join(stagingDir, `${index}.bin`), bytes);
      await this.add({ ...item, kind: 'writeBundle', stagingDir, files: uris });
      return { folder: to, uris };
    });
  }

  private get stagingRoot(): string {
    return join(this.environment.agentWorkPath, 'pending');
  }
  private recordId(id: string): string {
    return `${this.workspaces.require().id}:${id}`;
  }
  private newItem(uri: Uri): Pick<PendingFileItem, 'id' | 'uri' | 'createdAt'> {
    return { id: createId('pending'), uri, createdAt: Date.now() };
  }
  private async list(): Promise<PendingFileItem[]> {
    if (!this.workspaces.current) return [];
    return (await this.records.list()).toSorted((a, b) => a.createdAt - b.createdAt);
  }
  private async add(item: PendingFileItem): Promise<void> {
    await this.records.put(item);
    await this.tell();
  }
  private async tell(): Promise<number> {
    const items = await this.list();
    this.channel.notify(PendingFilesChanged, { items });
    return items.length;
  }

  /** 있는 파일과도, 승인을 기다리는 것과도 겹치지 않는 이름 */
  private async reserve(folder: Uri, name: string, isFolder = false, more: readonly Uri[] = []): Promise<Uri> {
    const taken = new Set([...more, ...(await this.list()).flatMap((item) => (item.kind === 'trash' ? [] : [item.uri, ...urisOf(item)]))].map((uri) => uri.toLowerCase()));
    const [stem, ext] = isFolder ? [name, ''] : splitName(name);
    for (let index = 1; ; index += 1) {
      const uri = joinPath(folder, index === 1 ? name : `${stem} ${index}${ext}`);
      if (!taken.has(uri.toLowerCase()) && !(await this.files.exists(uri))) return uri;
    }
  }

  /** 파일이나 폴더의 지금 모습. 내용을 다 읽지 않고 크기와 고친 시각으로 안다 */
  private async stampOf(uri: Uri): Promise<string> {
    const { files } = this.workspaces.require();
    return withFileErrors(async () => {
      const found = await files.find(uri);
      if (!found) throw new AppError('not_found', `없어졌거나 이름이 바뀌어 버리지 않았습니다: ${uri}`, { hint: '거절하면 목록에서 사라집니다' });
      const entries = found.kind === 'directory' ? await files.listDir(uri, { recursive: true, includeHidden: true }) : (await files.listDir(parentOf(uri), { includeHidden: true })).filter(({ path }) => path === uri);
      return JSON.stringify(entries.map(({ path, kind, size, mtimeMs }) => (kind === 'file' ? [path, size, mtimeMs] : [path])).sort(([a], [b]) => (String(a) < String(b) ? -1 : 1)));
    });
  }

  /** 하나가 안 되어도 나머지는 마저 한다 */
  private decide(id: string | null, act: (item: PendingFileItem) => Promise<void>): Promise<{ left: number; failed: ErrorShape[] }> {
    return this.sequence.run('change', async () => {
      const failed: ErrorShape[] = [];
      for (const item of await this.list()) {
        if (id !== null && item.id !== id) continue;
        try {
          await act(item);
          await this.records.remove({ ids: [this.recordId(item.id)] });
        } catch (error) {
          failed.push(AppError.from(error).toShape());
        }
      }
      return { left: await this.tell(), failed };
    });
  }

  private async apply(item: PendingFileItem): Promise<void> {
    const { files } = this.workspaces.require();
    switch (item.kind) {
      case 'saveImage':
        return this.stagedImages.commitUri(item.uri);
      case 'writeFile':
        await writeNew(files, item.uri, await readFile(item.stagingPath));
        return this.discard(item);
      case 'writeBundle': {
        // 다 있는지, 자리가 비었는지 먼저 본다. 반만 넣고 멈추지 않는다
        const contents = await Promise.all(item.files.map((_, index) => readFile(join(item.stagingDir, `${index}.bin`))));
        for (const [index, uri] of item.files.entries()) {
          if ((await this.files.exists(uri)) && !Buffer.from((await this.files.readBytes(uri)).bytes).equals(contents[index]!)) throw new AppError('conflict', `같은 이름의 다른 파일이 생겨 넣지 못했습니다: ${uri}`);
        }
        for (const [index, uri] of item.files.entries()) await writeNew(files, uri, contents[index]!);
        return this.discard(item);
      }
      case 'trash': {
        for (const { uri, stamp } of item.targets) {
          if ((await this.stampOf(uri)) !== stamp) throw new AppError('conflict', `승인을 기다리는 사이 바뀌어 버리지 않았습니다: ${uri}`, { hint: '거절하면 목록에서 사라집니다' });
        }
        const { failed } = await this.agentFiles.change({ kind: 'trash', uris: [...urisOf(item)] }, new AbortController().signal);
        if (failed.length > 0) throw new AppError('io_error', `휴지통으로 보내지 못했습니다: ${failed.join(', ')}`);
      }
    }
  }

  private async discard(item: PendingFileItem): Promise<void> {
    if (item.kind === 'saveImage') await this.stagedImages.discardUri(item.uri);
    // 맡아 둔 사본을 못 지워도 결정은 끝난 것이다
    if (item.kind === 'writeFile') await rm(item.stagingPath, { force: true }).catch(() => undefined);
    if (item.kind === 'writeBundle') await rm(item.stagingDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

registerSingleton(IPendingFilesHostService, PendingFilesHostService, [IWindowChannel, IEnvironmentService, IFileHostService, IStagedImagesHostService, IAgentFilesHostService, IDatabase, IWorkspaceHostService]);

class PendingFilesHost {
  constructor(..._services: unknown[]) {}
}
hostContributions.register('pendingFiles', PendingFilesHost, [IPendingFilesHostService]);
