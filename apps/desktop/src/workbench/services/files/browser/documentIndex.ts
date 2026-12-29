import type { Uri } from 'contracts';
import { rankItems } from 'navigator';
import { Disposable } from '../../../../base/common/lifecycle';
import { Emitter, onUnexpectedError } from '../../../../base/common/event';
import { parentOf } from '../../../../base/common/path';
import { createLinkResolver, documentName } from '../../../../editor/common/linkResolver';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkspaceService } from '../../workspace/common/workspace';
import { IDocumentIndex, type FoundDocument } from '../common/documentIndex';
import { IFileService } from '../common/fileService';

class DocumentIndex extends Disposable implements IDocumentIndex {
  private links = createLinkResolver([]);
  private isLoaded = false;
  private readonly changed = this.register(new Emitter<void>());
  readonly onDidChange = this.changed.event;
  private loading: Promise<{ files: readonly Uri[]; folders: readonly Uri[] }> | null = null;

  constructor(
    private readonly files: IFileService,
    workspaces: IWorkspaceService,
  ) {
    super();
    this.register(files.onDidChange((changes) => changes.some(({ kind }) => kind !== 'changed') && this.reload()));
    this.register(workspaces.onDidOpen(() => this.reload()));
  }

  private reload(): void {
    this.loading = null;
    this.load().catch(onUnexpectedError);
  }
  private load(): Promise<{ files: readonly Uri[]; folders: readonly Uri[] }> {
    this.loading ??= this.files.list('', { recursive: true }).then((entries) => {
      const files: Uri[] = [];
      const folders: Uri[] = [];
      for (const entry of entries) {
        if (entry.kind === 'directory') folders.push(entry.uri);
        else files.push(entry.uri);
      }
      this.links = createLinkResolver(files);
      this.isLoaded = true;
      this.changed.fire();
      return { files, folders };
    });
    return this.loading;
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
    return this.links.resolve(target, from) ?? target;
  }

  isMissing(target: string, from: Uri | null): boolean {
    return this.isLoaded && target !== '' && this.links.resolve(target, from) === null;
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
