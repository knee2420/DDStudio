import type { FileSystemEvent, FileSystemProvider } from 'filesystem';
import type { FileChange, Uri } from 'contracts';
import { baseName, freeName, joinPath, parentOf } from '../../../base/common/path';
import { Disposable, DisposableStore, toDisposable } from '../../../base/common/lifecycle';
import { Emitter, type Event } from '../../../base/common/event';
import { hostContributions } from '../../instantiation/common/contributions';
import { registerSingleton } from '../../instantiation/common/extensions';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import { AppError } from '../../ipc/common/appError';
import { IWindowChannel } from '../../ipc/common/channels';
import { ITelemetryService } from '../../telemetry/common/telemetry';
import { IWorkspaceHostService } from '../../workspaces/common/workspaces';
import { CopyFile, ImportFile, ListFileTimes, CreateFolder, FilesChanged, FindFile, isTextFile, ListFiles, MoveFiles, ReadFile, ReadFileBytes, SaveAttachment, TrashFile, WriteFile } from '../common/files';
import { toFileError, withFileErrors } from './fileErrors';

const MAX_ATTACHMENT = 100 * 1024 * 1024;

/** 자료 번호로 온 파일을 읽어 주는 쪽. 자료 기능이 넣는다 */
export type SourceReader = (sourceId: string) => Promise<{ bytes: Uint8Array; version: string }>;

/** 본체의 다른 기능이 작업 폴더의 파일을 다루는 곳 */
export const IFileHostService = createServiceIdentifier<IFileHostService>('fileHostService');
export interface IFileHostService {
  readonly onDidChange: Event<readonly FileChange[]>;
  read(uri: Uri): Promise<{ content: string; version: string }>;
  readBytes(uri: Uri): Promise<{ bytes: Uint8Array; version: string }>;
  exists(uri: Uri): Promise<boolean>;
  /** version이 null이면 새 파일이어야 한다 */
  write(uri: Uri, content: string, version: string | null): Promise<{ version: string }>;
  saveAttachment(document: Uri, name: string, bytes: Uint8Array, folder?: string | null): Promise<Uri>;
  /** saveAttachment가 쓸 자리. 같은 그림이 이미 있으면 그것이고, 새로 쓸 것이면 isNew다 */
  placeAttachment(document: Uri, name: string, bytes: Uint8Array, folder?: string | null, /** 아직 없지만 쓰기로 한 이름 */ reserved?: readonly Uri[]): Promise<{ uri: Uri; isNew: boolean }>;
  /** 새 파일로 쓴다. 같은 이름이 있으면 번호를 붙인다 */
  create(folder: Uri, name: string, bytes: Uint8Array): Promise<Uri>;
  /** 글이 든 파일의 주소 */
  listText(folder?: Uri): Promise<Uri[]>;
  setSourceReader(reader: SourceReader): void;
  readSource(sourceId: string): Promise<{ bytes: Uint8Array; version: string }>;
  /** 승인하면 생길 파일을 미리 보여 주는 쪽. 파일이 없을 때만 묻는다. 모르면 null */
  setUpcomingReader(reader: (uri: Uri) => Promise<Uint8Array | null>): void;
}

export class FileHostService extends Disposable implements IFileHostService {
  private readonly changed = this.register(new Emitter<readonly FileChange[]>());
  readonly onDidChange = this.changed.event;
  private readonly watching = this.register(new DisposableStore());
  private sourceReader: SourceReader | undefined;
  private upcomingReader: ((uri: Uri) => Promise<Uint8Array | null>) | undefined;

  constructor(
    private readonly workspaces: IWorkspaceHostService,
    private readonly telemetry?: ITelemetryService,
  ) {
    super();
    const watch = () => {
      this.watching.clear();
      const files = workspaces.current?.files;
      if (files) {
        this.watching.add(
          toDisposable(
            files.watch(null, (events) => {
              const changes = events.map(toChange);
              if (changes.length > 0) this.telemetry?.count('files.watch_burst', changes.length);
              this.changed.fire(changes);
            }),
          ),
        );
      }
    };
    this.register(workspaces.onDidChange(watch));
    watch();
  }

  private get files(): FileSystemProvider {
    return this.workspaces.require().files;
  }

  read(uri: Uri): Promise<{ content: string; version: string }> {
    return withFileErrors(async () => {
      const { content, version } = await this.files.readFile(uri);
      return { content, version };
    });
  }
  readBytes(uri: Uri): Promise<{ bytes: Uint8Array; version: string }> {
    return withFileErrors(async () => {
      try {
        const { data, version } = await this.files.readBytes(uri);
        return { bytes: data, version };
      } catch (error) {
        const upcoming = toFileError(error).code === 'not_found' ? await this.upcomingReader?.(uri) : null;
        if (!upcoming) throw error;
        return { bytes: upcoming, version: 'upcoming' };
      }
    });
  }
  exists(uri: Uri): Promise<boolean> {
    return withFileErrors(() => this.files.exists(uri));
  }
  write(uri: Uri, content: string, version: string | null): Promise<{ version: string }> {
    return withFileErrors(async () => {
      const saved = await this.files.writeFile(uri, content, version === null ? { createOnly: true } : { expectedVersion: version });
      return { version: saved.version! };
    });
  }

  async saveAttachment(document: Uri, name: string, bytes: Uint8Array, setting: string | null = null): Promise<Uri> {
    const { uri, isNew } = await this.placeAttachment(document, name, bytes, setting);
    if (isNew) await withFileErrors(() => this.files.writeBytes(uri, bytes, { createOnly: true }));
    return uri;
  }
  placeAttachment(document: Uri, name: string, bytes: Uint8Array, setting: string | null = null, reserved: readonly Uri[] = []): Promise<{ uri: Uri; isNew: boolean }> {
    if (bytes.byteLength > MAX_ATTACHMENT) throw new AppError('too_large', '100MB가 넘는 파일은 넣을 수 없습니다');
    return withFileErrors(async () => {
      const folder = this.attachmentFolder(document, setting);
      const clean = baseName(name.replaceAll('\\', '/')).replace(/[<>:"|?*\u0000-\u001f]/g, '_') || '파일';
      const entries = (await this.files.exists(folder)) && folder ? await this.files.listDir(folder) : folder ? [] : await this.files.listDir('');
      const names = new Map(entries.map((entry) => [entry.name.toLowerCase(), entry]));
      const same = names.get(clean.toLowerCase());
      if (same?.kind === 'file' && same.size === bytes.byteLength) {
        const { data } = await this.files.readBytes(same.path);
        if (Buffer.from(data).equals(bytes)) return { uri: same.path, isNew: false };
      }
      const taken = new Set(reserved.map((uri) => uri.toLowerCase()));
      return { uri: joinPath(folder, freeName(clean, (candidate) => names.has(candidate.toLowerCase()) || taken.has(joinPath(folder, candidate).toLowerCase()))), isNew: true };
    });
  }

  create(folder: Uri, name: string, bytes: Uint8Array): Promise<Uri> {
    return withFileErrors(async () => {
      const names = new Set(!folder || (await this.files.exists(folder)) ? (await this.files.listDir(folder)).map((entry) => entry.name.toLowerCase()) : []);
      const uri = joinPath(folder, freeName(name.replace(/[<>:"|?*\\/\u0000-\u001f]/g, '_'), (candidate) => names.has(candidate.toLowerCase())));
      await this.files.writeBytes(uri, bytes, { createOnly: true });
      return uri;
    });
  }

  /** 비우면 문서와 같은 폴더에 둔다. `..` 등 상위 탈출 조각은 걸러낸다 */
  private attachmentFolder(document: Uri, setting: string | null): Uri {
    if (typeof setting !== 'string') return parentOf(document);
    if (setting === '/' || setting === '') return '';
    const clean = (raw: string) =>
      raw
        .replaceAll('\\', '/')
        .split('/')
        .map((segment) => segment.replace(/[<>:"|?*\u0000-\u001f]/g, '').trim())
        .filter((segment) => segment !== '' && segment !== '.' && segment !== '..')
        .join('/');
    if (setting === '.' || setting === './') return parentOf(document);
    if (setting.startsWith('./')) {
      const sub = clean(setting.slice(2));
      return sub ? joinPath(parentOf(document), sub) : parentOf(document);
    }
    return clean(setting);
  }

  listText(folder: Uri = ''): Promise<Uri[]> {
    return withFileErrors(async () => (await this.files.listNames(folder, { recursive: true })).filter((entry) => entry.kind === 'file' && isTextFile(entry.path)).map((entry) => entry.path));
  }

  setUpcomingReader(reader: (uri: Uri) => Promise<Uint8Array | null>): void {
    this.upcomingReader = reader;
  }
  setSourceReader(reader: SourceReader): void {
    this.sourceReader = reader;
  }
  readSource(sourceId: string): Promise<{ bytes: Uint8Array; version: string }> {
    if (!this.sourceReader) throw new AppError('not_found', '자료를 읽을 수 없습니다');
    return this.sourceReader(sourceId);
  }
}
registerSingleton(IFileHostService, FileHostService, [IWorkspaceHostService, ITelemetryService]);

/** 이 파일이나 폴더 아래의 파일과 고친 때, 크기. 목록에 보이지 않을 것과 없는 것은 뺀다 */
export async function filesUnder(provider: FileSystemProvider, path: string): Promise<{ path: string; size: number; mtimeMs: number }[]> {
  const kind = path === '' ? 'directory' : (await provider.find(path))?.kind;
  if (kind === undefined) return [];
  // 본 다음에 지워졌을 수 있다
  if (kind === 'file') return provider.stat(path).then(({ size, mtimeMs }) => [{ path, size, mtimeMs }], () => []);
  return (await provider.listDir(path, { recursive: true })).flatMap((entry) => (entry.kind === 'file' ? [{ path: entry.path, size: entry.size, mtimeMs: entry.mtimeMs }] : []));
}

/** 하나라도 옮기지 못하면 옮긴 것을 되돌린다. 반만 옮겨지면 어디까지 되었는지 알 수 없다 */
export async function moveAll(provider: Pick<FileSystemProvider, 'rename'>, moves: readonly { from: Uri; to: Uri }[]): Promise<void> {
  const done: { from: Uri; to: Uri }[] = [];
  try {
    for (const move of moves) {
      await provider.rename(move.from, move.to);
      done.push(move);
    }
  } catch (error) {
    const stuck: Uri[] = [];
    for (const { from, to } of done.toReversed()) await provider.rename(to, from).catch(() => stuck.push(to));
    if (stuck.length > 0) throw new AppError('io_error', `옮기다가 멈췄고, 제자리로 돌리지 못한 파일이 있습니다: ${stuck.join(', ')}`, { cause: error });
    throw error;
  }
}

const KINDS = { create: 'added', change: 'changed', delete: 'deleted', rename: 'moved' } as const;
const toChange = (event: FileSystemEvent): FileChange => ({ uri: event.path, oldUri: event.oldPath ?? null, kind: KINDS[event.kind] });

class FileHost extends Disposable {
  constructor(channel: IWindowChannel, files: IFileHostService, workspaces: IWorkspaceHostService) {
    super();
    const provider = () => workspaces.require().files;
    this.register(files.onDidChange((changes) => channel.notify(FilesChanged, { changes: [...changes] })));
    this.register(
      channel.handle(ListFiles, ({ uri, recursive }) =>
        withFileErrors(async () => ({ entries: (await provider().listNames(uri, { recursive })).map(({ path, name, kind }) => ({ uri: path, name, kind })) })),
      ),
    );
    this.register(
      channel.handle(FindFile, ({ uri }) =>
        withFileErrors(async () => {
          const found = await provider().find(uri);
          return { entry: found && { uri: found.path, name: found.name, kind: found.kind } };
        }),
      ),
    );
    this.register(channel.handle(ReadFile, ({ uri }) => files.read(uri)));
    this.register(
      channel.handle(ReadFileBytes, ({ uri, sourceId }) => {
        if (uri !== null) return files.readBytes(uri);
        if (sourceId !== null) return files.readSource(sourceId);
        throw new AppError('invalid', '파일이나 자료 가운데 하나는 있어야 합니다');
      }),
    );
    this.register(channel.handle(WriteFile, ({ uri, content, version }) => files.write(uri, content, version)));
    this.register(channel.handle(SaveAttachment, async ({ document, name, bytes, folder }) => ({ uri: await files.saveAttachment(document, name, bytes, folder) })));
    this.register(
      channel.handle(ListFileTimes, ({ uri }) =>
        withFileErrors(async () => ({ times: (await provider().listDir(uri)).map(({ path, mtimeMs, birthtimeMs }) => ({ uri: path, modifiedAt: mtimeMs, createdAt: birthtimeMs })) })),
      ),
    );
    this.register(
      channel.handle(CopyFile, ({ from, to }) =>
        withFileErrors(async () => {
          if (await provider().exists(to)) throw new AppError('conflict', `이미 있습니다: ${to}`);
          await provider().copy(from, to);
        }),
      ),
    );
    this.register(
      channel.handle(ImportFile, async ({ folder, name, bytes }) => {
        if (bytes.byteLength > MAX_ATTACHMENT) throw new AppError('too_large', '100MB가 넘는 파일은 넣을 수 없습니다');
        return { uri: await files.create(folder, name, bytes) };
      }),
    );
    this.register(channel.handle(CreateFolder, ({ uri }) => withFileErrors(() => provider().mkdir(uri))));
    this.register(channel.handle(MoveFiles, ({ moves }) => withFileErrors(() => moveAll(provider(), moves))));
    this.register(
      channel.handle(TrashFile, ({ uris }) =>
        withFileErrors(async () => {
          for (const uri of uris) await provider().moveToTrash(uri);
        }),
      ),
    );
  }
}
hostContributions.register('files', FileHost, [IWindowChannel, IFileHostService, IWorkspaceHostService]);
