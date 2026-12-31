import { join } from 'node:path';
import type { Uri } from 'contracts';
import type { ChangeTracker, CheckpointSummary, FileContent, FileDiffEntry, VersionControl, WorkspaceFile, WorkspaceHost } from 'version-control';
import { createDiskStorage } from 'version-control/node';
import { Sequencer } from '../../../../base/common/async';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable, DisposableStore, toDisposable } from '../../../../base/common/lifecycle';
import { createDocumentCompare } from '../../../../editor/common/documentCompare';
import { IEnvironmentService } from '../../../../platform/environment/common/environment';
import { filesUnder, IFileHostService } from '../../../../platform/files/node/fileService';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { AppError, isAppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IWorkspaceHostService, type HostWorkspace } from '../../../../platform/workspaces/common/workspaces';
import { IDocumentVersionsHostService } from '../../documentVersions/common/documentVersions';
import { CommitVersion, CompareVersions, defaultLabel, GetVersionStatus, ListVersions, RestoreVersion, VersionsChanged, type ChangeStatus, type VersionChange, type VersionInfo } from '../common/versions';

/** 이보다 큰 파일은 버전에 담지 않는다. 영상 하나가 버전마다 쌓이지 않게 한다 */
const MAX_FILE = 20 * 1024 * 1024;

/** 목록에서 커밋마다 보일 만큼만. 나머지는 견주기에서 본다 */
const MAX_LISTED = 200;


const toChange = ({ kind, path, oldPath, contentChanged }: FileDiffEntry): VersionChange => ({ kind, uri: path, oldUri: oldPath ?? null, contentChanged });
const toInfo = ({ id, label, createdAt, fileCount, parentId, changes }: CheckpointSummary): VersionInfo => ({
  id,
  label,
  createdAt,
  files: fileCount,
  parentId: changes ? (parentId ?? null) : null,
  changeCount: changes?.length ?? 0,
  changes: (changes ?? []).slice(0, MAX_LISTED).map(toChange),
});
/** 사람이 남긴 것만 커밋이다. 이 화면이 생기기 전에 저절로 남은 것(에이전트의 것과 「되돌리기 전」)은 보관만 한다 */
const isCommit = ({ authorType, changes, label }: CheckpointSummary) => authorType === 'human' && !(changes === undefined && label === '되돌리기 전');
async function commitsOf(engine: VersionControl): Promise<CheckpointSummary[]> {
  return (await engine.checkpoints.summaries()).filter(isCommit);
}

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
function createHost({ files }: HostWorkspace, documents: IDocumentVersionsHostService): WorkspaceHost {
  const read = async (path: string): Promise<{ content: FileContent; version: string } | null> => {
    if (!(await files.exists(path))) return null;
    const { data, version } = await files.readBytes(path);
    return { content: toContent(data), version };
  };
  const stamps = async (within: readonly string[] = ['']) =>
    new Map((await Promise.all(within.map((path) => filesUnder(files, path)))).flat().flatMap(({ path, size, mtimeMs }) => (size <= MAX_FILE ? [[path, `${size}:${mtimeMs}`] as const] : [])));
  return {
    stamps,
    list: async () => [...(await stamps()).keys()],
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
    async move(from, to) {
      await files.rename(from, to);
      await documents.move(from, to).catch(onUnexpectedError);
    },
  };
}

interface Session {
  host: WorkspaceHost;
  engine: VersionControl;
  tracker: ChangeTracker;
}

/** 작업 폴더 전체를 커밋하고, 마지막 커밋에서 바뀐 것을 알리고, 되돌린다 */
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
    private readonly documents: IDocumentVersionsHostService,
  ) {
    super();
    this.register(workspaces.onDidChange((workspace) => this.open(workspace)));
    this.open(workspaces.current);
    this.register(files.onDidChange((changes) => void this.session?.tracker.refresh(changes.flatMap(({ uri, oldUri }) => (oldUri === null ? [uri] : [uri, oldUri]))).catch(onUnexpectedError)));

    this.register(channel.handle(GetVersionStatus, () => this.status()));
    this.register(channel.handle(CommitVersion, (input) => this.inTurn(async (session) => {
      const last = (await commitsOf(session.engine)).at(-1);
      // 파일이 바뀌었다는 소식은 조금 늦게 오므로, 이름을 짓기 전에 다시 견준다
      if (last && input.label === null) await session.tracker.refresh();
      const label = input.label ?? (last ? defaultLabel(this.status().changes) : '첫 커밋');
      const { checkpoint, created } = await session.engine.save(session.host, { label, parentId: last?.id ?? null });
      if (!created) return { version: toInfo(checkpoint), created };
      await session.tracker.setBaseline(checkpoint.id);
      this.announce(true);
      return { version: toInfo(checkpoint), created };
    })));
    this.register(channel.handle(ListVersions, async () => ({ versions: (await commitsOf(this.require().engine)).map(toInfo) })));
    this.register(channel.handle(CompareVersions, ({ from, to, uris }) => this.compare(from, to, uris)));
    this.register(channel.handle(RestoreVersion, ({ id, uris }) => this.inTurn(async (session) => {
      await this.checkpoint(session, id);
      const result = await session.engine.restore(session.host, id, uris ? { paths: uris } : {});
      if (!result.ok) throw new AppError('conflict', result.notRolledBack.length > 0 ? `${result.error} · 원래대로 돌리지 못한 파일: ${result.notRolledBack.join(', ')}` : result.error);
      await session.tracker.refresh(result.changedPaths);
      return { changed: result.changedPaths };
    })));
  }

  private open(workspace: HostWorkspace | null): void {
    this.watching.clear();
    this.session = null;
    if (!workspace) return;
    const host = createHost(workspace, this.documents);
    const engine = createDocumentCompare(createDiskStorage(join(this.environment.versionsPath, workspace.id)));
    const tracker = engine.trackChanges(host);
    this.session = { host, engine, tracker };
    this.watching.add(toDisposable(tracker.subscribe(() => this.announce(false))));
    const closing = new AbortController();
    this.watching.add(toDisposable(() => closing.abort()));
    // 큰 폴더면 오래 걸리므로 기다리지 않는다. 다 읽으면 알린다
    void (async () => {
      const last = (await commitsOf(engine)).at(-1);
      await tracker.setBaseline(last?.id ?? null);
      await tracker.refresh();
      // 처음 여는 폴더는 내용을 미리 담아, 처음 커밋할 때 기다리지 않게 한다
      if (!last) await engine.storeAhead(host, closing.signal);
    })().catch((error: unknown) => void (closing.signal.aborted || onUnexpectedError(error)));
  }

  private require(): Session {
    this.workspaces.require();
    return this.session!;
  }
  private inTurn<T>(work: (session: Session) => Promise<T>): Promise<T> {
    const session = this.require();
    return this.sequence.run('versions', () => work(session));
  }
  private checkpoint({ engine }: Pick<Session, 'engine'>, id: string) {
    return engine.checkpoints.get(id).catch((error: unknown) => {
      throw new AppError('not_found', `없는 커밋입니다: ${id}`, { cause: error });
    });
  }

  private status(): ChangeStatus {
    const state = this.session?.tracker.getState();
    return {
      baseline: state?.baselineId ?? null,
      ready: state?.isReady ?? false,
      changes: (state?.changes ?? []).map(toChange),
    };
  }
  private announce(list: boolean): void {
    this.channel.notify(VersionsChanged, { status: this.status(), list });
  }

  private async compare(from: string, to: string | null, uris: readonly Uri[] | null): Promise<{ before: WorkspaceFile[]; after: WorkspaceFile[] }> {
    const { engine, host } = this.require();
    const { checkpoints } = engine;
    const old = (await this.checkpoint({ engine }, from)).files;
    const now = to !== null ? (await this.checkpoint({ engine }, to)).files : uris === null ? Object.fromEntries(await engine.scan(host)) : null;
    // 내용은 달라진 파일만 읽는다
    const paths = uris !== null ? [...uris] : [...new Set([...Object.keys(old), ...Object.keys(now!)])].filter((path) => old[path]?.hash !== now![path]?.hash);
    const readNow = async (path: string): Promise<WorkspaceFile[]> => {
      const content = await host.read(path).catch((error: unknown) => {
        if (isAppError(error, 'not_found')) return null;
        throw error;
      });
      return content === null ? [] : [{ path, content }];
    };
    const [before, after] = await Promise.all([checkpoints.files(from, paths), to !== null ? checkpoints.files(to, paths) : Promise.all(paths.map(readNow)).then((files) => files.flat())]);
    // 같은 파일은 넘기지 않는다
    const oldContents = new Map(before.map((file) => [file.path, file.content]));
    const newContents = new Map(after.map((file) => [file.path, file.content]));
    const differs = ({ path }: WorkspaceFile) => !sameContent(oldContents.get(path) ?? null, newContents.get(path) ?? null);
    return { before: before.filter(differs), after: after.filter(differs) };
  }
}
hostContributions.register('versions', VersionsHost, [IWindowChannel, IWorkspaceHostService, IFileHostService, IEnvironmentService, IDocumentVersionsHostService]);
