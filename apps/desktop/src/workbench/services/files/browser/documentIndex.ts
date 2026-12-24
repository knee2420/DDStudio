import type { Uri } from 'contracts';
import { rankItems } from 'navigator';
import { Disposable } from '../../../../base/common/lifecycle';
import { onUnexpectedError } from '../../../../base/common/event';
import { baseName, joinPath, parentOf, withoutExtension } from '../../../../base/common/path';
import { isMarkdown, isOutline } from '../../../../editor/common/editorRegistry';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkspaceService } from '../../workspace/common/workspace';
import { IDocumentIndex, type FoundDocument } from '../common/documentIndex';
import { IFileService } from '../common/fileService';

/** 확장자를 떼고 적는 문서 */
const isNote = (uri: Uri) => isMarkdown(uri) || isOutline(uri);
const nameOf = (uri: Uri) => (isNote(uri) ? withoutExtension(baseName(uri)) : baseName(uri));

class DocumentIndex extends Disposable implements IDocumentIndex {
  private uris: readonly Uri[] = [];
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
    this.loading ??= this.files.list('', { recursive: true }).then((entries) => (this.uris = entries.filter((entry) => entry.kind === 'file').map((entry) => entry.uri)));
    return this.loading;
  }

  async resolve(target: string, from: Uri | null): Promise<Uri | null> {
    await this.all();
    return this.find(target, from);
  }
  resolveNow(target: string, from: Uri | null): Uri {
    return this.find(target, from) ?? target;
  }

  async search(query: string): Promise<FoundDocument[]> {
    const items = (await this.all()).map((uri) => ({ id: uri, label: nameOf(uri), detail: parentOf(uri) }));
    return rankItems(query, items)
      .slice(0, 50)
      .map(({ id, label, detail = '' }) => ({ uri: id, name: label, folder: detail }));
  }

  async linkTo(uri: Uri): Promise<string> {
    const name = nameOf(uri);
    const same = (await this.all()).filter((other) => nameOf(other).toLowerCase() === name.toLowerCase());
    return same.length > 1 ? (isNote(uri) ? withoutExtension(uri) : uri) : name;
  }

  private find(target: string, from: Uri | null): Uri | null {
    let wanted = target.replace(/^\.\//, '');
    try {
      wanted = decodeURI(wanted);
    } catch {
      // 퍼센트 글자를 그대로 쓴 이름이다
    }
    const folder = from === null ? '' : parentOf(from);
    const lower = wanted.toLowerCase();
    const matches = (uri: Uri, path: string) => uri.toLowerCase() === path || (isNote(uri) && withoutExtension(uri).toLowerCase() === path);
    for (const path of [normalize(joinPath(folder, lower)), normalize(lower)]) {
      const exact = this.uris.find((uri) => matches(uri, path));
      if (exact) return exact;
    }
    const ends = this.uris.filter((uri) => matches(uri, lower) || uri.toLowerCase().endsWith(`/${lower}`) || (isNote(uri) && withoutExtension(uri).toLowerCase().endsWith(`/${lower}`)));
    // 같은 폴더의 것, 다음은 얕은 곳의 것
    return ends.sort((a, b) => Number(parentOf(b) === folder) - Number(parentOf(a) === folder) || a.split('/').length - b.split('/').length)[0] ?? null;
  }
}
registerSingleton(IDocumentIndex, DocumentIndex, [IFileService, IWorkspaceService]);

function normalize(path: string): string {
  const parts: string[] = [];
  for (const part of path.split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
}
