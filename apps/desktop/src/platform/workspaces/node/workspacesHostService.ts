import { createHash } from 'node:crypto';
import { mkdir, stat } from 'node:fs/promises';
import { basename, dirname, join, parse, resolve, sep } from 'node:path';
import { createLocalLightProvider } from 'filesystem/node';
import { z } from 'zod';
import { Sequencer } from '../../../base/common/async';
import { Emitter } from '../../../base/common/event';
import { Disposable } from '../../../base/common/lifecycle';
import { IEnvironmentService } from '../../environment/common/environment';
import { hostContributions } from '../../instantiation/common/contributions';
import { registerSingleton } from '../../instantiation/common/extensions';
import { AppError } from '../../ipc/common/appError';
import { IWindowChannel } from '../../ipc/common/channels';
import { INativeHost } from '../../native/common/nativeHost';
import { IDatabase } from '../../storage/common/storage';
import { ITelemetryService } from '../../telemetry/common/telemetry';
import { CreateWorkspace, ForgetWorkspace, GetWorkspace, IWorkspaceHostService, ListWorkspaces, PickWorkspace, ReopenWorkspace, workspaceNameProblem, type HostWorkspace, type RecentWorkspace } from '../common/workspaces';

const RECENT = 'workspaces.recent';
const MAX_RECENT = 12;
const Recent = z.array(z.object({ id: z.string(), name: z.string(), rootPath: z.string() }));

/** 같은 폴더면 늘 같은 번호 */
export const workspaceIdOf = (rootPath: string): string =>
  createHash('sha256').update(process.platform === 'win32' ? rootPath.toLowerCase() : rootPath).digest('hex').slice(0, 20);

export class WorkspaceHostService extends Disposable implements IWorkspaceHostService {
  private readonly changed = this.register(new Emitter<HostWorkspace | null>());
  readonly onDidChange = this.changed.event;
  private opened: HostWorkspace | null = null;
  private readonly sequence = new Sequencer();

  constructor(
    private readonly database: IDatabase,
    private readonly native: INativeHost,
    private readonly telemetry: ITelemetryService,
  ) {
    super();
  }

  get current(): HostWorkspace | null {
    return this.opened;
  }

  require(): HostWorkspace {
    if (!this.opened) throw new AppError('not_found', '열린 작업 폴더가 없습니다');
    return this.opened;
  }

  open(path: string): Promise<HostWorkspace> {
    return this.sequence.run('open', async () => {
      const rootPath = resolve(path);
      if (this.opened?.rootPath === rootPath) return this.opened;
      const found = await stat(rootPath).catch(() => null);
      if (!found?.isDirectory()) throw new AppError('not_found', '폴더가 없습니다');
      const files = await this.telemetry.measure('workspace.provider', () => createLocalLightProvider({ rootDir: rootPath, extraIgnore: ['.obsidian', '.trash'], host: { moveToTrash: (target) => this.native.moveToTrash(target) } }));
      const before = this.opened;
      const workspace: HostWorkspace = { id: workspaceIdOf(rootPath), name: basename(rootPath) || rootPath, rootPath, files };
      this.opened = workspace;
      await this.saveRecent([workspace, ...(await this.recent()).filter((item) => item.id !== workspace.id)].slice(0, MAX_RECENT));
      this.changed.fire(workspace);
      if (before) await this.telemetry.measure('workspace.release', () => before.files.dispose());
      return workspace;
    });
  }

  async recent(): Promise<RecentWorkspace[]> {
    return Recent.catch([]).parse(await this.database.records.settings.get(RECENT));
  }
  private async saveRecent(recent: readonly RecentWorkspace[]): Promise<void> {
    await this.database.records.settings.put({ id: RECENT, workspaceId: '', keys: {}, body: recent.map(({ id, name, rootPath }) => ({ id, name, rootPath })) });
  }

  forget(id: string): Promise<void> {
    return this.sequence.run('open', async () => {
      if (this.opened?.id === id) throw new AppError('invalid', '열려 있는 폴더는 목록에서 뺄 수 없습니다');
      await this.saveRecent((await this.recent()).filter((item) => item.id !== id));
      // 다시 열면 파일에서 다시 만든다. 대화와 마킹은 남긴다
      await this.database.index.clear(id);
    });
  }

  override dispose(): void {
    void this.opened?.files.dispose();
    super.dispose();
  }
}
registerSingleton(IWorkspaceHostService, WorkspaceHostService, [IDatabase, INativeHost, ITelemetryService]);

const isFolder = (path: string) => stat(path).then((found) => found.isDirectory(), () => false);
/** 같은 이름의 폴더를 가를 만큼만. 전체 경로는 화면에 넘기지 않는다 */
function locationOf(rootPath: string): string {
  const { root } = parse(rootPath);
  const parent = dirname(rootPath);
  if (parent === root) return root;
  return dirname(parent) === root ? parent : `${root}…${sep}${basename(parent)}`;
}

const info = ({ id, name }: { id: string; name: string }) => ({ id, name });

class WorkspaceHost extends Disposable {
  constructor(channel: IWindowChannel, workspaces: IWorkspaceHostService, native: INativeHost, environment: IEnvironmentService) {
    super();
    /** 골랐지만 아직 열지 않은 폴더 */
    const picked = new Map<string, string>();
    const remember = (path: string) => {
      const rootPath = resolve(path);
      const id = workspaceIdOf(rootPath);
      picked.set(id, rootPath);
      return { id, name: basename(rootPath) || rootPath };
    };
    this.register(
      channel.handle(PickWorkspace, async () => {
        const path = await native.pickFolder('작업 폴더 고르기');
        return { workspace: path === null ? null : remember(path), pickedAt: Date.now() };
      }),
    );
    this.register(
      channel.handle(CreateWorkspace, async ({ name }) => {
        const problem = workspaceNameProblem(name);
        if (problem) throw new AppError('invalid', problem);
        const parent = await native.pickFolder(`「${name}」을 만들 곳 고르기`);
        const pickedAt = Date.now();
        if (parent === null) return { workspace: null, pickedAt };
        const path = join(parent, name);
        await mkdir(path).catch((error: NodeJS.ErrnoException) => {
          throw error.code === 'EEXIST' ? new AppError('conflict', `그곳에 「${name}」이 이미 있습니다`, { cause: error }) : AppError.from(error);
        });
        return { workspace: remember(path), pickedAt };
      }),
    );
    this.register(
      channel.handle(ListWorkspaces, async () => ({
        workspaces: await Promise.all((await workspaces.recent()).map(async ({ id, name, rootPath }) => ({ id, name, location: locationOf(rootPath), exists: await isFolder(rootPath) }))),
      })),
    );
    this.register(channel.handle(ForgetWorkspace, ({ id }) => workspaces.forget(id)));
    this.register(
      channel.handle(ReopenWorkspace, async ({ id }) => {
        const rootPath = picked.get(id) ?? (await workspaces.recent()).find((item) => item.id === id)?.rootPath;
        if (!rootPath) throw new AppError('not_found', '최근 폴더에 없습니다');
        const workspace = info(await workspaces.open(rootPath));
        picked.delete(id);
        return { workspace };
      }),
    );
    // 켤 때 함께 열 폴더가 있으면 그것, 없으면 마지막에 열었던 폴더
    let first: Promise<unknown> | undefined;
    this.register(
      channel.handle(GetWorkspace, async () => {
        first ??= (async () => {
          const path = environment.folderToOpen ?? (await workspaces.recent())[0]?.rootPath;
          // 마지막 폴더가 없어졌으면 고르는 화면부터 보인다
          if (path && !workspaces.current) await workspaces.open(path).catch(() => undefined);
        })();
        await first;
        return { workspace: workspaces.current && info(workspaces.current), recent: (await workspaces.recent()).map(info) };
      }),
    );
  }
}
hostContributions.register('workspaces', WorkspaceHost, [IWindowChannel, IWorkspaceHostService, INativeHost, IEnvironmentService]);
