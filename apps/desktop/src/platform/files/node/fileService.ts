import type { FileSystemEvent, FileSystemProvider } from 'filesystem';
import type { FileChange, Uri } from 'contracts';
import { baseName, extensionOf, freeName, joinPath, parentOf } from '../../../base/common/path';
import { Disposable, DisposableStore, toDisposable } from '../../../base/common/lifecycle';
import { Emitter, type Event } from '../../../base/common/event';
import { hostContributions } from '../../instantiation/common/contributions';
import { registerSingleton } from '../../instantiation/common/extensions';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import { AppError } from '../../ipc/common/appError';
import { IWindowChannel } from '../../ipc/common/channels';
import { IWorkspaceHostService } from '../../workspaces/common/workspaces';
import { CreateFolder, FilesChanged, FindFile, ListFiles, MoveFile, ReadFile, ReadFileBytes, SaveAttachment, SearchFiles, TrashFile, WriteFile } from '../common/files';
import { withFileErrors } from './fileErrors';

const TEXT = new Set(['md', 'markdown', 'txt', 'json', 'jsonl', 'outline', 'csv', 'tsv', 'yaml', 'yml', 'toml', 'html', 'css', 'xml', 'svg', 'js', 'ts', 'tsx', 'jsx', 'py']);
const MAX_ATTACHMENT = 100 * 1024 * 1024;

export interface FileMatches {
  uri: Uri;
  matches: { line: number; text: string; ranges: [number, number][] }[];
}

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
  saveAttachment(document: Uri, name: string, bytes: Uint8Array): Promise<Uri>;
  /** 글이 든 파일의 주소 */
  listText(folder?: Uri): Promise<Uri[]>;
  search(query: { text: string; matchCase: boolean; limit: number; within?: readonly Uri[]; read?: (uri: Uri) => Promise<string | null> }, signal?: AbortSignal): Promise<{ groups: FileMatches[]; truncated: boolean }>;
  setSourceReader(reader: SourceReader): void;
  readSource(sourceId: string): Promise<{ bytes: Uint8Array; version: string }>;
}

export class FileHostService extends Disposable implements IFileHostService {
  private readonly changed = this.register(new Emitter<readonly FileChange[]>());
  readonly onDidChange = this.changed.event;
  private readonly watching = this.register(new DisposableStore());
  private sourceReader: SourceReader | undefined;

  constructor(private readonly workspaces: IWorkspaceHostService) {
    super();
    const watch = () => {
      this.watching.clear();
      const files = workspaces.current?.files;
      if (files) this.watching.add(toDisposable(files.watch(null, (events) => this.changed.fire(events.map(toChange)))));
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

  saveAttachment(document: Uri, name: string, bytes: Uint8Array): Promise<Uri> {
    if (bytes.byteLength > MAX_ATTACHMENT) throw new AppError('too_large', '100MB가 넘는 파일은 넣을 수 없습니다');
    return withFileErrors(async () => {
      const folder = await this.attachmentFolder(document);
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

  /** 옵시디언의 설정을 따른다. 없으면 맨 위의 attachments */
  private async attachmentFolder(document: Uri): Promise<Uri> {
    const text = await this.files.readFile('.obsidian/app.json').then(({ content }) => content, () => '{}');
    let setting: unknown;
    try {
      setting = (JSON.parse(text) as { attachmentFolderPath?: unknown }).attachmentFolderPath;
    } catch {
      setting = undefined;
    }
    if (typeof setting !== 'string') return 'attachments';
    if (setting === '/' || setting === '') return '';
    return setting === '.' || setting.startsWith('./') ? joinPath(parentOf(document), setting.slice(2)) : setting.replace(/^\/|\/$/g, '');
  }

  listText(folder: Uri = ''): Promise<Uri[]> {
    return withFileErrors(async () => (await this.files.listNames(folder, { recursive: true })).filter((entry) => entry.kind === 'file' && TEXT.has(extensionOf(entry.path))).map((entry) => entry.path));
  }

  async search(
    { text, matchCase, limit, within, read }: { text: string; matchCase: boolean; limit: number; within?: readonly Uri[]; read?: (uri: Uri) => Promise<string | null> },
    signal?: AbortSignal,
  ): Promise<{ groups: FileMatches[]; truncated: boolean }> {
    const groups: FileMatches[] = [];
    const wanted = matchCase ? text : text.toLowerCase();
    if (!wanted) return { groups, truncated: false };
    let left = limit;
    const all = [...new Set((await Promise.all((within?.length ? within : ['']).map(async (uri) => (TEXT.has(extensionOf(uri)) ? [uri] : this.listText(uri))))).flat())];
    for (const uri of all) {
      if (signal?.aborted) throw new AppError('cancelled', '찾기를 멈췄습니다');
      if (left <= 0) break;
      // 읽는 사이에 지워졌거나 너무 큰 파일 하나 때문에 전체를 실패로 만들지 않는다
      const content = (await read?.(uri)) ?? (await this.read(uri).then((file) => file.content, () => null));
      if (content === null) continue;
      const matches: FileMatches['matches'] = [];
      for (const [index, line] of content.split('\n').entries()) {
        const source = matchCase ? line : line.toLowerCase();
        const ranges: [number, number][] = [];
        for (let at = source.indexOf(wanted); at >= 0 && left > 0; at = source.indexOf(wanted, at + wanted.length)) {
          ranges.push([at, at + wanted.length]);
          left -= 1;
        }
        if (ranges.length > 0) matches.push(shorten({ line: index + 1, text: line.replace(/\r$/, ''), ranges }));
        if (left <= 0) break;
      }
      if (matches.length > 0) groups.push({ uri, matches });
    }
    return { groups, truncated: left <= 0 };
  }

  setSourceReader(reader: SourceReader): void {
    this.sourceReader = reader;
  }
  readSource(sourceId: string): Promise<{ bytes: Uint8Array; version: string }> {
    if (!this.sourceReader) throw new AppError('not_found', '자료를 읽을 수 없습니다');
    return this.sourceReader(sourceId);
  }
}
registerSingleton(IFileHostService, FileHostService, [IWorkspaceHostService]);

const KINDS = { create: 'added', change: 'changed', delete: 'deleted', rename: 'moved' } as const;
const toChange = (event: FileSystemEvent): FileChange => ({ uri: event.path, oldUri: event.oldPath ?? null, kind: KINDS[event.kind] });

/** 한 줄이 아주 긴 파일(JSON 등)도 있어 찾은 자리 둘레만 남긴다 */
function shorten(match: FileMatches['matches'][number]): FileMatches['matches'][number] {
  if (match.text.length <= 300) return match;
  const from = Math.max(0, match.ranges[0]![0] - 60);
  return { line: match.line, text: match.text.slice(from, from + 300), ranges: match.ranges.filter(([start, end]) => start >= from && end <= from + 300).map(([start, end]) => [start - from, end - from]) };
}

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
    this.register(channel.handle(SaveAttachment, async ({ document, name, bytes }) => ({ uri: await files.saveAttachment(document, name, bytes) })));
    this.register(channel.handle(CreateFolder, ({ uri }) => withFileErrors(() => provider().mkdir(uri))));
    this.register(channel.handle(MoveFile, ({ from, to }) => withFileErrors(() => provider().rename(from, to))));
    this.register(
      channel.handle(TrashFile, ({ uris }) =>
        withFileErrors(async () => {
          for (const uri of uris) await provider().moveToTrash(uri);
        }),
      ),
    );
    this.register(channel.handle(SearchFiles, (query, { signal }) => files.search(query, signal)));
  }
}
hostContributions.register('files', FileHost, [IWindowChannel, IFileHostService, IWorkspaceHostService]);
