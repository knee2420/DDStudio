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
import { CopyFile, ImportFile, ListFileTimes, CreateFolder, FilesChanged, FindFile, isTextFile, ListFiles, MoveFile, ReadFile, ReadFileBytes, SaveAttachment, TrashFile, WriteFile } from '../common/files';
import { withFileErrors } from './fileErrors';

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
  /** 새 파일로 쓴다. 같은 이름이 있으면 번호를 붙인다 */
  create(folder: Uri, name: string, bytes: Uint8Array): Promise<Uri>;
  /** 글이 든 파일의 주소 */
  listText(folder?: Uri): Promise<Uri[]>;
  setSourceReader(reader: SourceReader): void;
  readSource(sourceId: string): Promise<{ bytes: Uint8Array; version: string }>;
}

export class FileHostService extends Disposable implements IFileHostService {
  private readonly changed = this.register(new Emitter<readonly FileChange[]>());
  readonly onDidChange = this.changed.event;
  private readonly watching = this.register(new DisposableStore());
  private sourceReader: SourceReader | undefined;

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
              if (changes.length > 0) this.telemetry?.count('files.watch_burst', changes.length, 'count');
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
      const { data, version } = await this.files.readBytes(uri);
      return { bytes: data, version };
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

  saveAttachment(document: Uri, name: string, bytes: Uint8Array, setting: string | null = null): Promise<Uri> {
    if (bytes.byteLength > MAX_ATTACHMENT) throw new AppError('too_large', '100MB가 넘는 파일은 넣을 수 없습니다');
    return withFileErrors(async () => {
      const folder = await this.attachmentFolder(document, setting);
      const clean = baseName(name.replaceAll('\\', '/')).replace(/[<>:"|?*\u0000-\u001f]/g, '_') || '파일';
      const entries = (await this.files.exists(folder)) && folder ? await this.files.listDir(folder) : folder ? [] : await this.files.listDir('');
      const names = new Map(entries.map((entry) => [entry.name.toLowerCase(), entry]));
      const same = names.get(clean.toLowerCase());
      if (same?.kind === 'file' && same.size === bytes.byteLength) {
        const { data } = await this.files.readBytes(same.path);
        if (Buffer.from(data).equals(bytes)) return same.path;
      }
      const uri = joinPath(folder, freeName(clean, (candidate) => names.has(candidate.toLowerCase())));
      await this.files.writeBytes(uri, bytes, { createOnly: true });
      return uri;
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

  /** 옵시디언의 설정을 따른다. 없으면 맨 위의 attachments */
  private async attachmentFolder(document: Uri, chosen: string | null): Promise<Uri> {
    const text = await this.files.readFile('.obsidian/app.json').then(({ content }) => content, () => '{}');
    let setting: unknown = chosen;
    if (chosen === null) try {
      setting = (JSON.parse(text) as { attachmentFolderPath?: unknown }).attachmentFolderPath;
    } catch {
      setting = undefined;
    }
    if (typeof setting !== 'string') return 'attachments';
    if (setting === '/' || setting === '') return '';
    return setting === '.' || setting.startsWith('./') ? joinPath(parentOf(document), setting.slice(2)) : setting.replace(/^\/|\/$/g, '');
  }

  listText(folder: Uri = ''): Promise<Uri[]> {
    return withFileErrors(async () => (await this.files.listNames(folder, { recursive: true })).filter((entry) => entry.kind === 'file' && isTextFile(entry.path)).map((entry) => entry.path));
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
    this.register(channel.handle(MoveFile, ({ from, to }) => withFileErrors(() => provider().rename(from, to))));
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
