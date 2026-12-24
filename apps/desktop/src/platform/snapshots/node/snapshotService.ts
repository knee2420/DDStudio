import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Snapshot, type SnapshotId, type SnapshotInput, type TaskId, type Uri } from 'contracts';
import { z } from 'zod';
import { createId } from '../../../base/common/ids';
import { Disposable } from '../../../base/common/lifecycle';
import { IEnvironmentService } from '../../environment/common/environment';
import { IFileHostService } from '../../files/node/fileService';
import { hostContributions } from '../../instantiation/common/contributions';
import { registerSingleton } from '../../instantiation/common/extensions';
import { AppError } from '../../ipc/common/appError';
import { IWindowChannel } from '../../ipc/common/channels';
import { IDatabase } from '../../storage/common/storage';
import { RecordStore } from '../../storage/node/recordStore';
import { IWorkspaceHostService } from '../../workspaces/common/workspaces';
import { DiscardSnapshots, ISnapshotHostService, SaveSnapshots, type SnapshotText } from '../common/snapshots';

const Saved = z.object({ snapshot: Snapshot, folder: z.string(), width: z.number().nullable() });
/** 작업 번호를 폴더 이름으로 쓴다. 밖으로 나가는 글자는 받지 않는다 */
const folderOf = (taskId: TaskId) => taskId.replace(/[^\w-]/g, '_');

class SnapshotHostService extends Disposable implements ISnapshotHostService {
  private readonly records;
  private liveReader: (uri: Uri) => Promise<SnapshotInput | null> = async () => null;

  constructor(
    channel: IWindowChannel,
    database: IDatabase,
    workspaces: IWorkspaceHostService,
    private readonly files: IFileHostService,
    private readonly environment: IEnvironmentService,
  ) {
    super();
    this.records = new RecordStore(database.records.snapshots, Saved, workspaces, ({ snapshot }) => ({ id: snapshot.snapshotId, keys: { task_id: snapshot.taskId, uri: snapshot.uri } }));
    this.register(channel.handle(SaveSnapshots, async ({ taskId, documents }) => ({ snapshots: await this.save(taskId, documents) })));
    this.register(channel.handle(DiscardSnapshots, ({ taskId }) => this.discard(taskId)));
  }

  async save(taskId: TaskId, documents: readonly SnapshotInput[]): Promise<Snapshot[]> {
    const folder = folderOf(taskId);
    await mkdir(join(this.environment.snapshotsPath, folder), { recursive: true });
    const saved = await Promise.all(
      documents.map(async ({ uri, content, version, width }) => {
        const snapshot: Snapshot = { snapshotId: createId('snap'), taskId, uri, version, createdAt: Date.now() };
        await writeFile(join(this.environment.snapshotsPath, folder, `${snapshot.snapshotId}.txt`), content);
        return { snapshot, folder, width: width || null };
      }),
    );
    await this.records.put(...saved);
    return saved.map(({ snapshot }) => snapshot);
  }
  async latest(taskId: TaskId, uri: Uri): Promise<SnapshotText | null> {
    const [last] = await this.records.list({ keys: { task_id: taskId, uri }, latest: 1 });
    return last ? this.open(last) : null;
  }
  async first(taskId: TaskId, uri: Uri): Promise<SnapshotText> {
    const [first] = await this.records.list({ keys: { task_id: taskId, uri } });
    if (!first) throw new AppError('not_found', '사본이 없습니다');
    return this.open(first);
  }
  async get(snapshotId: SnapshotId): Promise<SnapshotText> {
    const saved = await this.records.get(snapshotId);
    if (!saved) throw new AppError('not_found', '없는 사본입니다');
    return this.open(saved);
  }
  async read(taskId: TaskId, uri: Uri): Promise<SnapshotText> {
    const found = await this.latest(taskId, uri);
    if (found) return found;
    const live = await this.liveReader(uri);
    const input: SnapshotInput = live ?? (await this.files.read(uri).then(({ content, version }) => ({ uri, content, version, nodeIds: [], width: 0 })));
    const [snapshot] = await this.save(taskId, [input]);
    return { snapshot: snapshot!, content: input.content, width: input.width || null };
  }
  async list(taskId: TaskId): Promise<Snapshot[]> {
    const newest = new Map((await this.records.list({ keys: { task_id: taskId } })).map(({ snapshot }) => [snapshot.uri, snapshot]));
    return [...newest.values()];
  }
  async discard(taskId: TaskId): Promise<void> {
    await this.records.remove({ keys: { task_id: taskId } });
    await rm(join(this.environment.snapshotsPath, folderOf(taskId)), { recursive: true, force: true });
  }
  setLiveReader(reader: (uri: Uri) => Promise<SnapshotInput | null>): void {
    this.liveReader = reader;
  }

  private async open({ snapshot, folder, width }: z.infer<typeof Saved>): Promise<SnapshotText> {
    try {
      return { snapshot, width, content: await readFile(join(this.environment.snapshotsPath, folder, `${snapshot.snapshotId}.txt`), 'utf8') };
    } catch (error) {
      throw new AppError('not_found', '사본의 글이 없어졌습니다', { cause: error });
    }
  }
}
registerSingleton(ISnapshotHostService, SnapshotHostService, [IWindowChannel, IDatabase, IWorkspaceHostService, IFileHostService, IEnvironmentService]);

class SnapshotHost {
  constructor(..._services: unknown[]) {}
}
hostContributions.register('snapshots', SnapshotHost, [ISnapshotHostService]);
