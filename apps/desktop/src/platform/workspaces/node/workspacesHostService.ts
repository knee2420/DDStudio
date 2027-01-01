import { mkdir, rename, stat } from 'node:fs/promises';
import { dirname, join, parse, resolve, sep } from 'node:path';
import { createLocalLightProvider } from 'filesystem/node';
import { delay, Sequencer } from '../../../base/common/async';
import { Emitter } from '../../../base/common/event';
import { Disposable } from '../../../base/common/lifecycle';
import { IEnvironmentService } from '../../environment/common/environment';
import { IRequestPipeline } from '../../pipeline/common/requestPipeline';
import { hostContributions } from '../../instantiation/common/contributions';
import { registerSingleton } from '../../instantiation/common/extensions';
import { AppError } from '../../ipc/common/appError';
import { IWindowChannel } from '../../ipc/common/channels';
import { INativeHost } from '../../native/common/nativeHost';
import { IIndexStorageService } from '../../storage/common/indexStorage';
import { IDatabase } from '../../storage/common/storage';
import { ITelemetryService } from '../../telemetry/common/telemetry';
import { CreateWorkspace, ForgetWorkspace, GetWorkspace, IWorkspaceHostService, ListWorkspaces, PickWorkspace, PickWorkspacePlace, RelinkWorkspace, RelocateWorkspace, ReopenWorkspace, workspaceNameProblem, type HostWorkspace, type WorkspaceRecord } from '../common/workspaces';
import { isInsidePath, isSamePath, nameOf, WorkspaceRegistry } from './workspaceRegistry';

const isFolder = (path: string) => stat(path).then((found) => found.isDirectory(), () => false);
const requireName = (name: string): string => {
  const problem = workspaceNameProblem(name);
  if (problem) throw new AppError('invalid', problem);
  return name;
};

/** 메뉴와 첫 화면에 보일 수. 나머지는 관리 창에 있다 */
const MAX_RECENT = 12;
const BUSY = ['EPERM', 'EBUSY', 'EACCES'];
/** 막 닫은 폴더는 윈도우가 잠깐 더 쥐고 있을 수 있다 */
async function moveFolder(from: string, to: string): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await rename(from, to);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? '';
      if (code === 'EXDEV') throw new AppError('invalid', '다른 드라이브로는 옮길 수 없습니다', { cause: error, hint: '탐색기에서 옮긴 뒤 「폴더 다시 잇기」를 하세요' });
      if (!BUSY.includes(code)) throw AppError.from(error);
      if (attempt >= 5) throw new AppError('denied', '다른 프로그램이 이 폴더를 쓰고 있습니다. 닫고 다시 해 주세요', { cause: error });
      await delay(100 * (attempt + 1));
    }
  }
}

export class WorkspaceHostService extends Disposable implements IWorkspaceHostService {
  private readonly changed = this.register(new Emitter<HostWorkspace | null>());
  readonly onDidChange = this.changed.event;
  private opened: HostWorkspace | null = null;
  private readonly sequence = new Sequencer();
  private readonly registry: WorkspaceRegistry;

  constructor(
    database: IDatabase,
    private readonly indexes: IIndexStorageService,
    private readonly native: INativeHost,
    private readonly telemetry: ITelemetryService,
    private readonly requests: Pick<IRequestPipeline, 'run'>,
  ) {
    super();
    this.registry = new WorkspaceRegistry(database);
  }

  get current(): HostWorkspace | null {
    return this.opened;
  }

  require(): HostWorkspace {
    if (!this.opened) throw new AppError('not_found', '열린 작업 폴더가 없습니다');
    return this.opened;
  }

  open(path: string): Promise<HostWorkspace> {
    return this.sequence.run('open', () => this.openAt(resolve(path)));
  }
  private async openAt(rootPath: string): Promise<HostWorkspace> {
    if (this.opened && isSamePath(this.opened.rootPath, rootPath)) return this.opened;
    if (!(await isFolder(rootPath))) throw new AppError('not_found', '폴더가 없습니다');
    await this.requireRoom(rootPath);
    const files = await this.telemetry.measure('workspace.provider', () => createLocalLightProvider({ rootDir: rootPath, extraIgnore: ['.obsidian', '.trash'], host: { moveToTrash: (target) => this.native.moveToTrash(target) } }));
    const before = this.opened;
    const workspace: HostWorkspace = { id: await this.registry.idAt(rootPath), name: nameOf(rootPath), rootPath, files };
    await this.registry.opened(workspace.id, rootPath);
    this.opened = workspace;
    this.changed.fire(workspace);
    if (before) await this.telemetry.measure('workspace.release', () => before.files.dispose());
    return workspace;
  }

  /** 목록에 있는 것은 요금제가 내려가도 연다. 새것을 더하는 것만 막는다 */
  async requireRoom(rootPath: string | null): Promise<void> {
    const known = await this.registry.list();
    if (rootPath === null || !known.some((item) => isSamePath(item.rootPath, rootPath))) await this.requests.run({ name: 'workspaces.add', from: 'host', feature: null, room: { limit: 'vaults', used: known.length } }, () => undefined);
  }

  list(): Promise<WorkspaceRecord[]> {
    return this.registry.list();
  }
  idAt(rootPath: string): Promise<string> {
    return this.registry.idAt(resolve(rootPath));
  }

  relocate(id: string, target: { name: string } | { parent: string }): Promise<WorkspaceRecord> {
    return this.sequence.run('open', async () => {
      const { rootPath: from } = await this.registry.get(id);
      if (!from || !(await isFolder(from))) throw new AppError('not_found', '폴더가 없어졌거나 옮겨졌습니다', { hint: '「폴더 다시 잇기」로 지금 있는 곳을 고르세요' });
      const to = 'name' in target ? join(dirname(from), requireName(target.name)) : join(resolve(target.parent), nameOf(from));
      if (to === from) return this.registry.get(id);
      if (isInsidePath(to, from)) throw new AppError('invalid', '자기 안으로는 옮길 수 없습니다');
      // 대소문자만 바꾸는 것은 같은 자리다
      if (!isSamePath(to, from) && (await stat(to).then(() => true, () => false))) throw new AppError('conflict', `그곳에 「${nameOf(to)}」이 이미 있습니다`);
      const opened = this.opened?.id === id ? this.opened : null;
      if (opened) {
        // 지켜보는 동안에는 폴더를 옮길 수 없다
        this.opened = null;
        this.changed.fire(null);
        await opened.files.dispose();
      }
      try {
        await moveFolder(from, to);
        await this.registry.moved(id, to);
      } finally {
        if (opened) await this.openAt((await this.registry.get(id)).rootPath);
      }
      return this.registry.get(id);
    });
  }

  relink(id: string, path: string): Promise<WorkspaceRecord> {
    return this.sequence.run('open', async () => {
      const rootPath = resolve(path);
      const { rootPath: before } = await this.registry.get(id);
      if (this.opened?.id === id || (before && (await isFolder(before)))) throw new AppError('invalid', '폴더가 있던 자리에 그대로 있습니다');
      if (!(await isFolder(rootPath))) throw new AppError('not_found', '폴더가 없습니다');
      const owner = (await this.registry.list()).find((item) => item.id !== id && isSamePath(item.rootPath, rootPath));
      if (owner) throw new AppError('conflict', `「${owner.name}」으로 이미 목록에 있는 폴더입니다`, { hint: '그것을 먼저 목록에서 빼세요' });
      await this.registry.moved(id, rootPath);
      return this.registry.get(id);
    });
  }

  forget(id: string): Promise<void> {
    return this.sequence.run('open', async () => {
      if (this.opened?.id === id) throw new AppError('invalid', '열려 있는 폴더는 목록에서 뺄 수 없습니다');
      await this.registry.remove(id);
      this.indexes.delete(id);
    });
  }

  override dispose(): void {
    void this.opened?.files.dispose();
    super.dispose();
  }
}
registerSingleton(IWorkspaceHostService, WorkspaceHostService, [IDatabase, IIndexStorageService, INativeHost, ITelemetryService, IRequestPipeline]);

/** 같은 이름의 폴더를 가를 만큼만. 전체 경로는 화면에 넘기지 않는다 */
function locationOf(rootPath: string): string {
  if (!rootPath) return '';
  const { root } = parse(rootPath);
  const parent = dirname(rootPath);
  if (parent === root) return root;
  return dirname(parent) === root ? parent : `${root}…${sep}${nameOf(parent)}`;
}

const info = ({ id, name }: { id: string; name: string }) => ({ id, name });

class WorkspaceHost extends Disposable {
  constructor(channel: IWindowChannel, workspaces: IWorkspaceHostService, native: INativeHost, environment: IEnvironmentService) {
    super();
    /** 골랐지만 아직 열지 않은 폴더 */
    const picked = new Map<string, string>();
    const remember = async (path: string) => {
      const rootPath = resolve(path);
      const id = await workspaces.idAt(rootPath);
      picked.set(id, rootPath);
      return { id, name: nameOf(rootPath) };
    };
    /** 골랐지만 아직 옮기지 않은 자리 */
    const places = new Map<string, string>();
    this.register(
      channel.handle(PickWorkspace, async () => {
        const path = await native.pickFolder('작업 폴더 고르기');
        return { workspace: path === null ? null : await remember(path), pickedAt: Date.now() };
      }),
    );
    this.register(
      channel.handle(CreateWorkspace, async ({ name }) => {
        requireName(name);
        await workspaces.requireRoom(null);
        const parent = await native.pickFolder(`「${name}」을 만들 곳 고르기`);
        const pickedAt = Date.now();
        if (parent === null) return { workspace: null, pickedAt };
        const path = join(parent, name);
        await mkdir(path).catch((error: NodeJS.ErrnoException) => {
          throw error.code === 'EEXIST' ? new AppError('conflict', `그곳에 「${name}」이 이미 있습니다`, { cause: error }) : AppError.from(error);
        });
        return { workspace: await remember(path), pickedAt };
      }),
    );
    this.register(
      channel.handle(ListWorkspaces, async () => ({
        workspaces: await Promise.all((await workspaces.list()).map(async ({ id, name, rootPath }) => ({ id, name, location: locationOf(rootPath), exists: rootPath !== '' && (await isFolder(rootPath)) }))),
      })),
    );
    this.register(
      channel.handle(PickWorkspacePlace, async ({ id }) => {
        const parent = await native.pickFolder('옮길 곳 고르기');
        if (parent !== null) places.set(id, parent);
        return { picked: parent !== null };
      }),
    );
    this.register(
      channel.handle(RelocateWorkspace, async ({ id, name }) => {
        if (name !== null) return { workspace: info(await workspaces.relocate(id, { name })) };
        const parent = places.get(id);
        if (parent === undefined) throw new AppError('invalid', '옮길 곳을 먼저 고르세요');
        places.delete(id);
        return { workspace: info(await workspaces.relocate(id, { parent })) };
      }),
    );
    this.register(
      channel.handle(RelinkWorkspace, async ({ id }) => {
        const path = await native.pickFolder('지금 있는 폴더 고르기');
        return { workspace: path === null ? null : info(await workspaces.relink(id, path)) };
      }),
    );
    this.register(channel.handle(ForgetWorkspace, ({ id }) => workspaces.forget(id)));
    this.register(
      channel.handle(ReopenWorkspace, async ({ id }) => {
        const rootPath = picked.get(id) ?? (await workspaces.list()).find((item) => item.id === id)?.rootPath;
        if (!rootPath) throw new AppError('not_found', '목록에 없는 폴더입니다');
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
          const path = environment.folderToOpen ?? (await workspaces.list())[0]?.rootPath;
          // 마지막 폴더가 없어졌으면 고르는 화면부터 보인다
          if (path && !workspaces.current) await workspaces.open(path).catch(() => undefined);
        })();
        await first;
        return { workspace: workspaces.current && info(workspaces.current), recent: (await workspaces.list()).slice(0, MAX_RECENT).map(info) };
      }),
    );
  }
}
hostContributions.register('workspaces', WorkspaceHost, [IWindowChannel, IWorkspaceHostService, INativeHost, IEnvironmentService]);
