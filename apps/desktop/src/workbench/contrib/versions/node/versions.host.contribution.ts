import { join } from 'node:path';
import type { Uri } from 'contracts';
import { createVersionControl, readWorkspace, type ChangeTracker, type Checkpoint, type FileContent, type VersionControl, type WorkspaceFile, type WorkspaceHost } from 'version-control';
import { createDiskStorage } from 'version-control/node';
import { Sequencer } from '../../../../base/common/async';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable, DisposableStore, toDisposable } from '../../../../base/common/lifecycle';
import { IEnvironmentService } from '../../../../platform/environment/common/environment';
import { IFileHostService } from '../../../../platform/files/node/fileService';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { AppError, isAppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IWorkspaceHostService, type HostWorkspace } from '../../../../platform/workspaces/common/workspaces';
import { CommitVersion, CompareVersions, defaultLabel, GetVersionStatus, ListVersions, RestoreVersion, VersionsChanged, type ChangeStatus, type VersionInfo } from '../common/versions';

/** 이보다 큰 파일은 버전에 담지 않는다. 영상 하나가 버전마다 쌓이지 않게 한다 */
const MAX_FILE = 20 * 1024 * 1024;

const toInfo = ({ id, label, authorType, agentRunId, createdAt, files }: Checkpoint): VersionInfo => ({
  id,
  label,
  author: authorType === 'agent' ? 'agent' : 'person',
  taskId: agentRunId ?? null,
  createdAt,
  files: Object.keys(files).length,
});

/** 글로 읽히면 글, 아니면 바이트 그대로 */
function toContent(bytes: Uint8Array): FileContent {
  if (bytes.subarray(0, 8000).includes(0)) return new Uint8Array(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return new Uint8Array(bytes);
  }
}
const sameContent = (a: FileContent | null, b: FileContent | null) =>
  a === b || (a instanceof Uint8Array && b instanceof Uint8Array && a.length === b.length && a.every((byte, index) => byte === b[index]));

/** 작업 폴더를 버전 관리 패키지가 아는 모양으로 */
function createHost({ files }: HostWorkspace): WorkspaceHost {
  const read = async (path: string): Promise<{ content: FileContent; version: string } | null> => {
    if (!(await files.exists(path))) return null;
    const { data, version } = await files.readBytes(path);
    return { content: toContent(data), version };
  };
  return {
    list: async () => (await files.listDir('', { recursive: true })).filter((entry) => entry.kind === 'file' && (entry.size ?? 0) <= MAX_FILE).map((entry) => entry.path),
    read: async (path) => (await read(path))?.content ?? null,
    async write(path, content, expected) {
      const current = await read(path);
      if (!sameContent(current?.content ?? null, expected)) throw new AppError('conflict', `그사이 바뀌었습니다: ${path}`);
      const options = current ? { expectedVersion: current.version } : { createOnly: true };
      if (typeof content === 'string') await files.writeFile(path, content, options);
      else await files.writeBytes(path, content, options);
    },
    // 버전에 없는 파일도 영영 지우지는 않는다
    remove: async (path) => void (await files.moveToTrash(path)),
    move: async (from, to) => void (await files.rename(from, to)),
  };
}

interface Session {
  host: WorkspaceHost;
  engine: VersionControl;
  tracker: ChangeTracker;
}

/** 작업 폴더마다 버전을 남기고 되돌린다 */
class VersionsHost extends Disposable {
  private session: Session | null = null;
  private readonly watching = this.register(new DisposableStore());
  /** 남기는 일과 되돌리는 일이 겹치지 않게 한다 */
  private readonly sequence = new Sequencer();

  constructor(
    private readonly channel: IWindowChannel,
    private readonly workspaces: IWorkspaceHostService,
    files: IFileHostService,
    private readonly environment: IEnvironmentService,
  ) {
    super();
    this.register(workspaces.onDidChange((workspace) => this.open(workspace)));
    this.open(workspaces.current);
    this.register(files.onDidChange((changes) => void this.session?.tracker.refresh(changes.flatMap(({ uri, oldUri }) => (oldUri === null ? [uri] : [uri, oldUri]))).catch(onUnexpectedError)));

    this.register(channel.handle(GetVersionStatus, () => this.status()));
    this.register(channel.handle(CommitVersion, (input) => this.inTurn(async (session) => {
      const { checkpoints } = session.engine;
      const current = await readWorkspace(session.host);
      const last = (await checkpoints.list()).at(-1);
      if (last && (await checkpoints.find(current))?.id === last.id) return { version: toInfo(last), created: false };
      // 파일이 바뀌었다는 소식은 조금 늦게 오므로, 이름을 짓기 전에 다시 견준다
      if (last && input.label === null) await session.tracker.refresh();
      const label = input.label ?? (last ? defaultLabel(this.status().changes) : '첫 버전');
      const checkpoint = await checkpoints.create(current, { label, authorType: input.author === 'agent' ? 'agent' : 'human', ...(input.taskId !== null && { agentRunId: input.taskId }) });
      await session.tracker.setBaseline(checkpoint.id);
      this.announce(true);
      return { version: toInfo(checkpoint), created: true };
    })));
    this.register(channel.handle(ListVersions, async ({ uri }) => {
      const all = await this.require().engine.checkpoints.list();
      const changed = uri === null ? all : all.filter((checkpoint, index) => checkpoint.files[uri]?.hash !== all[index - 1]?.files[uri]?.hash);
      return { versions: changed.map(toInfo) };
    }));
    this.register(channel.handle(CompareVersions, ({ from, to, uri }) => this.compare(from, to, uri)));
    this.register(channel.handle(RestoreVersion, ({ id, uris }) => this.inTurn(async (session) => {
      await this.checkpoint(session, id);
      const { safety, result } = await session.engine.restore(session.host, id, { ...(uris && { paths: uris }), safetyLabel: '되돌리기 전' });
      await session.tracker.setBaseline((await session.engine.checkpoints.list()).at(-1)!.id);
      this.announce(true);
      if (!result.ok) throw new AppError('conflict', result.notRolledBack.length > 0 ? `${result.error} · 원래대로 돌리지 못한 파일: ${result.notRolledBack.join(', ')}` : result.error);
      await session.tracker.refresh(result.changedPaths);
      return { safety: toInfo(safety), changed: result.changedPaths };
    })));
  }

  private open(workspace: HostWorkspace | null): void {
    this.watching.clear();
    this.session = null;
    if (!workspace) return;
    const host = createHost(workspace);
    const engine = createVersionControl(createDiskStorage(join(this.environment.versionsPath, workspace.id)));
    const tracker = engine.trackChanges(host);
    this.session = { host, engine, tracker };
    this.watching.add(toDisposable(tracker.subscribe(() => this.announce(false))));
    // 큰 폴더면 오래 걸리므로 기다리지 않는다. 다 읽으면 알린다
    void (async () => {
      await tracker.setBaseline((await engine.checkpoints.list()).at(-1)?.id ?? null);
      await tracker.refresh();
    })().catch(onUnexpectedError);
  }

  private require(): Session {
    this.workspaces.require();
    return this.session!;
  }
  private inTurn<T>(work: (session: Session) => Promise<T>): Promise<T> {
    const session = this.require();
    return this.sequence.run('versions', () => work(session));
  }
  private async checkpoint({ engine }: Session, id: string): Promise<Checkpoint> {
    const found = (await engine.checkpoints.list()).find((checkpoint) => checkpoint.id === id);
    if (!found) throw new AppError('not_found', `없는 버전입니다: ${id}`);
    return found;
  }

  private status(): ChangeStatus {
    const state = this.session?.tracker.getState();
    return {
      baseline: state?.baselineId ?? null,
      ready: state?.isReady ?? false,
      changes: (state?.changes ?? []).map(({ kind, path, oldPath, contentChanged }) => ({ kind, uri: path, oldUri: oldPath ?? null, contentChanged })),
    };
  }
  private announce(list: boolean): void {
    this.channel.notify(VersionsChanged, { status: this.status(), list });
  }

  private async compare(from: string, to: string | null, uri: Uri | null): Promise<{ before: WorkspaceFile[]; after: WorkspaceFile[] }> {
    const session = this.require();
    const { checkpoints } = session.engine;
    const before = await checkpoints.files((await this.checkpoint(session, from)).id, uri === null ? undefined : [uri]);
    const after =
      to !== null
        ? await checkpoints.files((await this.checkpoint(session, to)).id, uri === null ? undefined : [uri])
        : uri === null
          ? await readWorkspace(session.host)
          : await session.host.read(uri).then((content) => (content === null ? [] : [{ path: uri, content }]), (error: unknown) => {
              if (isAppError(error, 'not_found')) return [];
              throw error;
            });
    // 같은 파일은 넘기지 않는다
    const old = new Map(before.map((file) => [file.path, file.content]));
    const now = new Map(after.map((file) => [file.path, file.content]));
    const differs = ({ path }: WorkspaceFile) => !sameContent(old.get(path) ?? null, now.get(path) ?? null);
    return { before: before.filter(differs), after: after.filter(differs) };
  }
}
hostContributions.register('versions', VersionsHost, [IWindowChannel, IWorkspaceHostService, IFileHostService, IEnvironmentService]);
