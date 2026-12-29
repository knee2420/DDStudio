import type { Uri } from 'contracts';
import type { TreeStore } from 'navigator';
import { baseName, freeName, joinPath, parentOf } from '../../../../base/common/path';
import { Deferred } from '../../../../base/common/async';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { ILayoutService } from '../../../browser/layout';
import { IFileService } from '../../../services/files/common/fileService';
import { EXPLORER_VIEW } from '../common/explorer';

/** 파일 목록을 밖에서 다루는 곳 */
export const IExplorerService = createServiceIdentifier<IExplorerService>('explorerService');
export interface IExplorerService {
  /** 고른 것이 든 폴더. 고른 것이 없으면 맨 위 */
  readonly currentFolder: Uri;
  /** 이미 있는 이름이면 번호를 붙인 이름 */
  freeUri(folder: Uri, name: string): Promise<Uri>;
  reveal(uri: Uri, options?: { rename?: boolean; /** 목록이 보이고 있을 때만, 목록을 앞으로 꺼내지 않고 */ quietly?: boolean }): Promise<void>;
  expandAll(): Promise<void>;
  collapseAll(): Promise<void>;
  /** 그린 쪽이 부른다 */
  attach(tree: TreeStore | null): void;
  select(items: readonly { id: string; isFolder: boolean }[]): void;
}

class ExplorerService implements IExplorerService {
  private tree = new Deferred<TreeStore>();
  currentFolder: Uri = '';

  constructor(
    private readonly layout: ILayoutService,
    private readonly files: IFileService,
  ) {}

  async expandAll(): Promise<void> {
    const folders = (await this.files.list('', { recursive: true })).filter(({ kind }) => kind === 'directory');
    (await this.tree.promise).setExpanded(folders.map(({ uri }) => uri));
  }
  async collapseAll(): Promise<void> {
    (await this.tree.promise).setExpanded([]);
  }
  attach(tree: TreeStore | null): void {
    if (tree) this.tree.resolve(tree);
    else this.tree = new Deferred();
  }
  select([item]: readonly { id: string; isFolder: boolean }[]): void {
    this.currentFolder = item ? (item.isFolder ? item.id : parentOf(item.id)) : '';
  }
  async freeUri(folder: Uri, name: string): Promise<Uri> {
    const taken = new Set((await this.files.list(folder)).map((entry) => baseName(entry.uri).toLowerCase()));
    return joinPath(folder, freeName(name, (candidate) => taken.has(candidate.toLowerCase())));
  }
  async reveal(uri: Uri, { rename = false, quietly = false }: { rename?: boolean; quietly?: boolean } = {}): Promise<void> {
    if (!quietly) this.layout.showView(EXPLORER_VIEW);
    const tree = await this.tree.promise;
    // 방금 만든 것은 목록이 아직 모를 수 있다
    if (!(await tree.reveal(uri))) {
      tree.refresh();
      if (!(await tree.reveal(uri))) return;
    }
    if (rename) tree.startRename(uri);
  }
}
registerSingleton(IExplorerService, ExplorerService, [ILayoutService, IFileService]);
