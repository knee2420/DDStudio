import type { Uri } from 'contracts';
import { rankItems } from 'navigator';
import { Disposable } from '../../../../base/common/lifecycle';
import { onUnexpectedError } from '../../../../base/common/event';
import { parentOf } from '../../../../base/common/path';
import { createLinkResolver, documentName } from '../../../../editor/common/linkResolver';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkspaceService } from '../../workspace/common/workspace';
import { IDocumentIndex, type FoundDocument } from '../common/documentIndex';
import { IFileService } from '../common/fileService';

class DocumentIndex extends Disposable implements IDocumentIndex {
  private links = createLinkResolver([]);
  private loading: Promise<readonly Uri[]> | null = null;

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
    this.all().catch(onUnexpectedError);
  }
  all(): Promise<readonly Uri[]> {
    this.loading ??= this.files.list('', { recursive: true }).then((entries) => {
      const uris = entries.filter((entry) => entry.kind === 'file').map((entry) => entry.uri);
      this.links = createLinkResolver(uris);
      return uris;
    });
    return this.loading;
  }

  async resolve(target: string, from: Uri | null): Promise<Uri | null> {
    await this.all();
    return this.links.resolve(target, from);
  }
  resolveNow(target: string, from: Uri | null): Uri {
    return this.links.resolve(target, from) ?? target;
  }

  async search(query: string): Promise<FoundDocument[]> {
    const items = (await this.all()).map((uri) => ({ id: uri, label: documentName(uri), detail: parentOf(uri) }));
    return rankItems(query, items)
      .slice(0, 50)
      .map(({ id, label, detail = '' }) => ({ uri: id, name: label, folder: detail }));
  }

  async linkTo(uri: Uri): Promise<string> {
    await this.all();
    return this.links.linkTo(uri);
  }
}
registerSingleton(IDocumentIndex, DocumentIndex, [IFileService, IWorkspaceService]);
