import { createHash } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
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
import { GetWorkspace, IWorkspaceHostService, PickWorkspace, ReopenWorkspace, type HostWorkspace } from '../common/workspaces';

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
      const recent = [workspace, ...(await this.recent()).filter((item) => item.id !== workspace.id)].slice(0, MAX_RECENT);
      await this.database.records.settings.put({ id: RECENT, workspaceId: '', keys: {}, body: recent.map(({ id, name, rootPath }) => ({ id, name, rootPath })) });
      this.changed.fire(workspace);
      if (before) await this.telemetry.measure('workspace.release', () => before.files.dispose());
      return workspace;
    });
  }

  async recent(): Promise<z.infer<typeof Recent>> {
    return Recent.catch([]).parse(await this.database.records.settings.get(RECENT));
  }

  override dispose(): void {
    void this.opened?.files.dispose();
    super.dispose();
  }
}
registerSingleton(IWorkspaceHostService, WorkspaceHostService, [IDatabase, INativeHost, ITelemetryService]);

const info = ({ id, name }: { id: string; name: string }) => ({ id, name });

class WorkspaceHost extends Disposable {
  constructor(channel: IWindowChannel, workspaces: IWorkspaceHostService, native: INativeHost, environment: IEnvironmentService) {
    super();
    this.register(
      channel.handle(PickWorkspace, async () => {
        const path = await native.pickFolder();
        const pickedAt = Date.now();
        return { workspace: path === null ? null : info(await workspaces.open(path)), pickedAt };
      }),
    );
    this.register(
      channel.handle(ReopenWorkspace, async ({ id }) => {
        const found = (await workspaces.recent()).find((item) => item.id === id);
        if (!found) throw new AppError('not_found', '최근 폴더에 없습니다');
        return { workspace: info(await workspaces.open(found.rootPath)) };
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
