import type { Uri } from 'contracts';
import { FileSystemError, type FileSystemProvider } from 'filesystem';
import { createSearchIndex, rewriteLinks, type IndexFiles, type IndexRecord, type IndexStore, type SearchIndex, type TextResult } from 'search-index';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable, DisposableStore, toDisposable } from '../../../../base/common/lifecycle';
import { createLinkResolver } from '../../../../editor/common/linkResolver';
import { ensureMarkdownEngine } from '../../../../editor/common/markdownEngine';
import { EXTRACTOR_VERSION, extractorFor, toReadable } from '../../../../editor/common/textExtractors';
import { IFileHostService } from '../../../../platform/files/node/fileService';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { AppError, isAppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IIndexStorageService } from '../../../../platform/storage/common/indexStorage';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { IWorkspaceHostService, type HostWorkspace } from '../../../../platform/workspaces/common/workspaces';
import { FixLinks, GetAllLinks, GetBrokenLinks, GetDocumentLinks, GetIndexStatus, GetTags, IndexStatusChanged, LinksChanged, PlanLinkFixes, QueryFiles, RebuildIndex, SearchFiles, type LinkFix } from '../common/searchIndex';

/** 화면은 색인이 덜 되었어도 된 만큼 먼저 보인다. 더 찾거나 끝나면 `LinksChanged`를 받고 다시 묻는다 */
const SHOW = { partial: true } as const;

/** 열린 작업 폴더의 색인. 찾기와 문서 사이의 링크는 모두 여기에 묻는다 */
export const ISearchIndexHostService = createServiceIdentifier<ISearchIndexHostService>('searchIndexHostService');
export interface ISearchIndexHostService {
  /** 열린 폴더의 것. 없으면 `not_found` */
  readonly current: SearchIndex;
  /** 지우고 파일에서 처음부터 다시 만든다 */
  rebuild(): void;
  /** 옮긴 뒤에 문서의 링크를 고친다. 고치지 못한 문서는 failed에 담는다 */
  fix(fixes: readonly LinkFix[]): Promise<{ links: number; documents: number; failed: Uri[] }>;
}

function filesOf(provider: FileSystemProvider): IndexFiles {
  const stampOf = ({ mtimeMs, size }: { mtimeMs: number; size: number }) => `${mtimeMs}:${size}`;
  return {
    async list(path) {
      const kind = path === '' ? 'directory' : (await provider.find(path))?.kind;
      if (kind === undefined) return [];
      // 본 다음에 지워졌을 수 있다
      if (kind === 'file') return provider.stat(path).then((file) => [{ path, stamp: stampOf(file) }], () => []);
      return (await provider.listDir(path, { recursive: true })).filter((entry) => entry.kind === 'file').map((entry) => ({ path: entry.path, stamp: stampOf(entry) }));
    },
    async read(path) {
      try {
        return (await provider.readFile(path)).content;
      } catch (error) {
        if (error instanceof FileSystemError && ['FILE_TOO_LARGE', 'NOT_FOUND'].includes(error.code)) return null;
        throw error;
      }
    },
  };
}

const storeOf = (store: ReturnType<IIndexStorageService['open']>): IndexStore => ({
  // 우리가 담은 것이고, 모양이 바뀌면 버전이 달라 다시 뽑는다
  load: async () => (await store.load()) as IndexRecord[],
  put: (entries) => store.put(entries.map(({ record, terms }) => ({ path: record.path, terms, body: record }))),
  remove: (paths) => store.remove(paths),
  find: (terms) => store.find(terms),
});

export class SearchIndexHostService extends Disposable implements ISearchIndexHostService {
  private readonly open = this.register(new DisposableStore());
  private index: SearchIndex | null = null;

  constructor(
    private readonly workspaces: IWorkspaceHostService,
    private readonly files: IFileHostService,
    private readonly storage: IIndexStorageService,
    private readonly telemetry: ITelemetryService,
    private readonly channel: Pick<IWindowChannel, 'notify'>,
  ) {
    super();
    this.register(workspaces.onDidChange((workspace) => this.use(workspace)));
    this.register(
      files.onDidChange((changes) => {
        const index = this.index;
        if (!index) return;
        const paths = changes.flatMap(({ uri, oldUri }) => (oldUri === null ? [uri] : [oldUri, uri]));
        this.telemetry
          .measure('index.refresh', { attributes: { count: paths.length } }, () => index.refresh(paths))
          .catch((error: unknown) => index === this.index && onUnexpectedError(error));
      }),
    );
    this.use(workspaces.current);
  }

  get current(): SearchIndex {
    if (!this.index) throw new AppError('not_found', '열린 작업 폴더가 없습니다');
    return this.index;
  }

  private use(workspace: HostWorkspace | null): void {
    this.open.clear();
    this.index = null;
    if (!workspace) return;
    const store = this.storage.open(workspace.id);
    // 닫은 뒤에 끝나는 일은 실패해도 된다
    const report = (error: unknown) => this.index === index && onUnexpectedError(error);
    const index: SearchIndex = createSearchIndex({ files: filesOf(workspace.files), store: storeOf(store), extractorFor, createResolver: createLinkResolver, version: EXTRACTOR_VERSION, onError: report });
    this.index = index;
    this.open.add(toDisposable(index.onDidChange((status) => this.channel.notify(IndexStatusChanged, { status }))));
    this.open.add(toDisposable(index.onDidChangeLinks(() => this.channel.notify(LinksChanged, {}))));
    this.open.add(
      toDisposable(() => {
        index.dispose();
        store.close();
      }),
    );
    // 문서의 표기는 편집기가 안다. 불러오는 사이에 폴더를 닫았으면 열지 않는다
    ensureMarkdownEngine()
      .then(() => (this.index === index ? this.telemetry.measure('index.open', () => index.open()) : undefined))
      .catch(report);
  }

  rebuild(): void {
    const workspace = this.workspaces.require();
    this.use(null);
    this.storage.delete(workspace.id);
    this.use(workspace);
  }

  async fix(fixes: readonly LinkFix[]) {
    const done = { links: 0, documents: 0, failed: [] as Uri[] };
    for (const { uri, replace } of fixes) {
      try {
        const count = await this.fixDocument(uri, new Map(replace));
        done.links += count;
        if (count > 0) done.documents += 1;
      } catch (error) {
        // 한 문서를 못 고쳤다고 나머지를 두지 않는다
        onUnexpectedError(error);
        done.failed.push(uri);
      }
    }
    return done;
  }

  private async fixDocument(uri: Uri, replace: ReadonlyMap<string, string>): Promise<number> {
    for (let attempt = 0; ; attempt += 1) {
      const { content, version } = await this.files.read(uri);
      const { text, count } = rewriteLinks(content, extractorFor(uri)!, replace);
      if (count === 0) return 0;
      try {
        await this.files.write(uri, text, version);
        return count;
      } catch (error) {
        // 그사이 바뀌었으면 새 글에서 다시 고친다
        if (attempt >= 3 || !isAppError(error, 'conflict')) throw error;
      }
    }
  }
}
registerSingleton(ISearchIndexHostService, SearchIndexHostService, [IWorkspaceHostService, IFileHostService, IIndexStorageService, ITelemetryService, IWindowChannel]);

class SearchIndexHost extends Disposable {
  constructor(channel: IWindowChannel, indexes: ISearchIndexHostService, workspaces: IWorkspaceHostService, telemetry: ITelemetryService) {
    super();
    const toFound = ({ groups, truncated }: TextResult) => ({ groups: groups.map(({ path, matches }) => ({ uri: path, matches: matches.map((match) => toReadable(path, match)) })), truncated });
    this.register(channel.handle(SearchFiles, async (query, { signal }) => telemetry.measure('index.search', async () => toFound(await indexes.current.search(query, signal)))));
    this.register(channel.handle(QueryFiles, async (query, { signal }) => telemetry.measure('index.query', async () => toFound(await indexes.current.query(query, signal)))));
    this.register(channel.handle(GetTags, async () => telemetry.measure('index.tags', async () => ({ tags: await indexes.current.tags(SHOW) }))));
    this.register(
      channel.handle(GetDocumentLinks, async ({ uri }) =>
        telemetry.measure('index.links', async () => {
          const [from, to] = await Promise.all([indexes.current.backlinks(uri, SHOW), indexes.current.links(uri, SHOW)]);
          return { links: { from: from.map(({ path, places }) => ({ uri: path, places: places.map((place) => toReadable(path, place)) })), to: to.map(({ target, path }) => ({ target, uri: path })) } };
        }),
      ),
    );
    this.register(channel.handle(RebuildIndex, () => indexes.rebuild()));
    this.register(channel.handle(GetAllLinks, async () => telemetry.measure('index.allLinks', async () => ({ links: await indexes.current.allLinks(SHOW) }))));
    this.register(
      channel.handle(GetBrokenLinks, async () =>
        telemetry.measure('index.brokenLinks', async () => ({ broken: (await indexes.current.brokenLinks(SHOW)).map(({ path, targets }) => ({ uri: path, targets })) })),
      ),
    );
    this.register(channel.handle(GetIndexStatus, () => ({ status: workspaces.current ? indexes.current.status : { phase: 'ready' as const, done: 0, total: 0 } })));
    this.register(
      channel.handle(PlanLinkFixes, async ({ from, to, saved }) =>
        telemetry.measure('index.planMove', async () => {
          const index = indexes.current;
          if (saved.length > 0) await index.refresh(saved);
          return { fixes: (await index.planMove([{ from, to }])).map(({ path, replace, count }) => ({ uri: path, replace: [...replace], count })) };
        }),
      ),
    );
    this.register(
      channel.handle(FixLinks, async ({ from, to, fixes }) =>
        telemetry.measure('index.fix', { attributes: { count: fixes.length } }, async () => {
          const done = await indexes.fix(fixes);
          // 파일이 바뀌었다는 알림을 기다리지 않는다. 이어서 또 옮길 수 있다
          await indexes.current.refresh([from, to, ...fixes.map(({ uri }) => uri)]);
          return done;
        }),
      ),
    );
  }
}
hostContributions.register('searchIndex', SearchIndexHost, [IWindowChannel, ISearchIndexHostService, IWorkspaceHostService, ITelemetryService]);
