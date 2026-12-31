import type { Uri } from 'contracts';
import { rankItems } from 'navigator';
import { Disposable } from '../../../../base/common/lifecycle';
import { Emitter, onUnexpectedError } from '../../../../base/common/event';
import { parentOf } from '../../../../base/common/path';
import { createLinkResolver, documentName } from '../../../../editor/common/linkResolver';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkspaceService } from '../../workspace/common/workspace';
import { IDocumentIndex, type FoundDocument } from '../common/documentIndex';
import { IFileService, type FileMove } from '../common/fileService';

interface Names {
  files: readonly Uri[];
  folders: readonly Uri[];
}
/** 이보다 많이 바뀌면 하나씩 묻지 않고 전체 목록을 다시 읽는다 */
const MANY = 200;
const byName = new Intl.Collator().compare;
const isInside = (uri: Uri, folder: Uri) => uri === folder || uri.startsWith(`${folder}/`);

/** 전체 목록은 폴더를 열 때 한 번 읽고, 그 뒤에는 바뀐 이름만 고친다 */
export class DocumentIndex extends Disposable implements IDocumentIndex {
  private links = createLinkResolver([]);
  private readonly expected = new Set<Uri>();
  private isLoaded = false;
  private readonly changed = this.register(new Emitter<void>());
  readonly onDidChange = this.changed.event;
  private loading: Promise<Names> | null = null;
  /** 몇 번째로 연 목록인지 */
  private opened = 0;
  /** 아직 목록에 옮겨 적지 않은 것 */
  private moves: FileMove[] = [];
  private touched = new Set<Uri>();

  constructor(
    private readonly files: IFileService,
    workspaces: IWorkspaceService,
  ) {
    super();
    this.register(files.onDidMove((move) => {
      this.moves.push(move);
      this.update();
    }));
    this.register(files.onDidChange((changes) => {
      const uris = changes.flatMap(({ kind, uri, oldUri }) => (kind === 'changed' ? [] : oldUri === null ? [uri] : [oldUri, uri]));
      if (uris.length === 0) return;
      for (const uri of uris) this.touched.add(uri);
      this.update();
    }));
    this.register(workspaces.onDidOpen(() => this.reload()));
  }

  private reload(): void {
    this.opened += 1;
    this.loading = null;
    this.moves = [];
    this.expected.clear();
    this.touched.clear();
    this.load().catch(onUnexpectedError);
  }
  private load(): Promise<Names> {
    if (this.loading) return this.loading;
    const { opened } = this;
    const loading = this.readAll().then((names) => {
      // 그사이 다른 폴더를 열었으면 그쪽의 목록이 맞다
      if (opened === this.opened) this.use(names);
      return names;
    });
    return this.keep(loading);
  }
  /** 실패한 목록은 두지 않는다. 다음에 다시 읽는다 */
  private keep(loading: Promise<Names>): Promise<Names> {
    this.loading = loading;
    loading.catch(() => {
      if (this.loading === loading) this.loading = null;
    });
    return loading;
  }
  private async readAll(): Promise<Names> {
    const entries = await this.files.list('', { recursive: true });
    const of = (kind: 'file' | 'directory') => entries.filter((entry) => entry.kind === kind).map(({ uri }) => uri);
    return { files: of('file'), folders: of('directory') };
  }
  private use(names: Names): void {
    this.links = createLinkResolver(names.files);
    for (const uri of names.files) this.expected.delete(uri);
    this.isLoaded = true;
    this.changed.fire();
  }

  /** 앞의 일이 끝난 뒤에, 그때까지 쌓인 것을 한 번에 옮겨 적는다 */
  private update(): void {
    const before = this.loading;
    if (!before) return this.reload();
    const { opened } = this;
    const loading = before.then(async (names) => {
      if (opened !== this.opened) return names;
      const [moves, touched] = [this.moves, [...this.touched]];
      this.moves = [];
      this.touched = new Set();
      if (moves.length === 0 && touched.length === 0) return names;
      const next = await this.apply(names, moves, touched);
      if (next !== names && opened === this.opened) this.use(next);
      return next;
    });
    this.keep(loading).catch(onUnexpectedError);
  }

  private async apply(names: Names, moves: readonly FileMove[], touched: readonly Uri[]): Promise<Names> {
    if (touched.length > MANY) return this.readAll();
    const files = new Set(names.files);
    const folders = new Set(names.folders);
    let isChanged = false;
    const remove = (folder: Uri) => {
      for (const all of [files, folders]) for (const uri of all) if (isInside(uri, folder)) isChanged = all.delete(uri) || isChanged;
    };
    const add = (all: Set<Uri>, uri: Uri) => {
      if (all.has(uri)) return;
      all.add(uri);
      isChanged = true;
    };
    for (const { from, to } of moves) {
      for (const all of [files, folders]) {
        const inside = [...all].filter((uri) => isInside(uri, from));
        for (const uri of inside) all.delete(uri);
        for (const uri of inside) all.add(to + uri.slice(from.length));
        isChanged ||= inside.length > 0;
      }
    }
    // 알림은 늦게, 나뉘어 온다. 무엇이라고 했는지보다 지금 있는지를 본다
    const found = await Promise.all(touched.map((uri) => this.files.find(uri)));
    for (const [at, uri] of touched.entries()) {
      const kind = found[at]?.kind;
      if (kind === 'file') {
        if (folders.has(uri)) remove(uri);
        add(files, uri);
      } else if (kind === 'directory') {
        if (folders.has(uri)) continue;
        files.delete(uri);
        add(folders, uri);
        // 폴더째로 들어오면 안의 것은 알려 오지 않을 수도 있다
        for (const entry of await this.files.list(uri, { recursive: true }).catch(() => [])) add(entry.kind === 'file' ? files : folders, entry.uri);
      } else remove(uri);
    }
    if (!isChanged) return names;
    // 새 파일을 담은 폴더의 알림이 아직 안 왔을 수 있다
    for (const uri of touched) if (files.has(uri) || folders.has(uri)) for (let folder = parentOf(uri); folder; folder = parentOf(folder)) folders.add(folder);
    for (const { to } of moves) for (let folder = parentOf(to); folder; folder = parentOf(folder)) folders.add(folder);
    return { files: [...files].sort(byName), folders: [...folders].sort(byName) };
  }

  all(): Promise<readonly Uri[]> {
    return this.load().then(({ files }) => files);
  }
  allFolders(): Promise<readonly Uri[]> {
    return this.load().then(({ folders }) => folders);
  }

  async resolve(target: string, from: Uri | null): Promise<Uri | null> {
    await this.all();
    return this.links.resolve(target, from);
  }
  resolveNow(target: string, from: Uri | null): Uri {
    return this.expected.has(target) ? target : (this.links.resolve(target, from) ?? target);
  }

  isMissing(target: string, from: Uri | null): boolean {
    return this.isLoaded && target !== '' && !this.expected.has(target) && this.links.resolve(target, from) === null;
  }

  expect(uris: readonly Uri[]): void {
    const fresh = uris.filter((uri) => !this.expected.has(uri));
    if (fresh.length === 0) return;
    for (const uri of fresh) this.expected.add(uri);
    this.changed.fire();
  }

  async search(query: string): Promise<FoundDocument[]> {
    const items = (await this.all()).map((uri) => ({ id: uri, label: documentName(uri), detail: parentOf(uri) }));
    return rankItems(query, items)
      .slice(0, 50)
      .map(({ id, label, detail = '' }) => ({ uri: id, name: label, folder: detail }));
  }

  linkToNow(uri: Uri): string {
    return this.links.linkTo(uri);
  }
  async linkTo(uri: Uri): Promise<string> {
    await this.all();
    return this.links.linkTo(uri);
  }
}
registerSingleton(IDocumentIndex, DocumentIndex, [IFileService, IWorkspaceService]);
