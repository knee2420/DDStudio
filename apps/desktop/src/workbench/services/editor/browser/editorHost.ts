import type { Anchor, Uri } from 'contracts';
import type { DocumentLocation, EditorServices, Measure } from 'editor-blocknote';
import { baseName, extensionOf, freeName, joinPath, parentOf } from '../../../../base/common/path';
import type { EditorHost } from '../../../../editor/browser/editorPane';
import { partOptions } from '../../../../editor/browser/embeds';
import { renderDiagram, renderMath } from '../../../../editor/browser/notations';
import { isMarkdown, isOutline } from '../../../../editor/common/editorRegistry';
import { documentName } from '../../../../editor/common/linkResolver';
import { getMenuActions, MenuId } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { workspaceFileUrl } from '../../../../platform/files/common/files';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { documentFlow, ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { ReadCover } from '../../../common/documentCover';
import { FindInFiles } from '../../../common/search';
import { OpenLink } from '../../../common/links';
import { ISearchIndexService } from '../../searchIndex/common/searchIndex';
import { EditorFocusKey } from '../../../common/contextkeys';
import { IDocumentIndex } from '../../files/common/documentIndex';
import { IFileService } from '../../files/common/fileService';
import { ITextFileService } from '../../textfile/common/textfiles';
import { IEditorService } from '../common/editorService';
import { IEditorHost } from './editorHostIdentifier';
import { mountEmbed } from './embedMount';
import { renderPdfBlock } from './pdfReaderPane';
import { findSyncedPlaces } from './syncedPlaces';

export { IEditorHost };

const decode = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};
const isWebAddress = (target: string) => /^[a-z][a-z\d+.-]*:/i.test(target);

class EditorHostService implements EditorHost {
  constructor(
    private readonly editors: IEditorService,
    private readonly files: IFileService,
    private readonly texts: ITextFileService,
    private readonly index: IDocumentIndex,
    private readonly commands: ICommandService,
    private readonly notifications: INotificationService,
    private readonly contextKeys: IContextKeyService,
    private readonly telemetry: ITelemetryService,
    private readonly instantiation: IInstantiationService,
    private readonly links: ISearchIndexService,
    private readonly entitlements: IEntitlementService,
    private readonly channel: IContractChannel,
  ) {}

  services(uri: Uri): EditorServices {
    return {
      language: 'ko',
      currentDocument: this.index.resolveNow(uri, null),
      searchDocuments: async (query) => (await Promise.all((await this.index.search(query)).map(async (found) => ({ target: await this.index.linkTo(found.uri), detail: found.folder })))),
      openDocument: (location) => this.openLocation(location, uri),
      openLink: (href) => this.openLink(href, uri),
      readDocument: async (target) => {
        const found = await this.index.resolve(target, uri);
        return found && this.readText(found);
      },
      watchDocument: (target, onChange) => {
        const touched = (changed: Uri) => this.index.resolveNow(target, uri) === changed && onChange();
        const subscriptions = [this.texts.onDidChange((change) => touched(change.uri)), this.files.onDidChange((changes) => changes.forEach((change) => touched(change.uri)))];
        return () => subscriptions.forEach((subscription) => subscription.dispose());
      },
      writeDocument: async (target, markdown) => {
        const found = await this.index.resolve(target, uri);
        if (!found) return;
        const reference = await this.texts.acquire(found);
        try {
          reference.model.setText(markdown, { origin: 'person' });
          await this.texts.save(found);
        } finally {
          reference.dispose();
        }
      },
      findSyncedPlaces: async ({ target, block }) => {
        const original = target === '' ? uri : await this.index.resolve(target, uri);
        if (!original || !block) return null;
        return findSyncedPlaces(original, block, {
          linksTo: async (document) => (await this.links.linksOf(document)).from,
          read: (document) => this.readText(document),
          resolve: (name, from) => this.index.resolve(name, from),
          describe: async (document) => ({ target: await this.index.linkTo(document), name: documentName(document), detail: parentOf(document), isCurrent: document === uri }),
        });
      },
      createDocument: (name, markdown) => this.createDocument(name, markdown, uri),
      saveFile: async (file) => (await this.saveFiles([file], uri))[0]!,
      isMissing: (target) => this.index.isMissing(target, uri),
      watchDocuments: (onChange) => {
        const subscription = this.index.onDidChange(onChange);
        return () => subscription.dispose();
      },
      // Markdown은 편집기가 제 모양으로 그린다
      mountEmbed: (embed, element) => (embed.target === '' || (!this.index.isMissing(embed.target, uri) && isMarkdown(this.index.resolveNow(embed.target, uri))) ? null : mountEmbed(this.instantiation, uri, embed, element)),
      renderMath,
      renderDiagram,
      renderPdf: (props) => renderPdfBlock(this.instantiation, this.index, uri, props),
      // 글을 골랐을 때 하는 일을 블록에도 한다
      blockActions: (isMulti) => getMenuActions(isMulti ? MenuId.DocumentBlocks : MenuId.DocumentSelection).flat().flatMap(({ action, when, showWhen }) => {
        if (!this.contextKeys.matches(when) || !this.contextKeys.matches(showWhen)) return [];
        const isLocked = action.feature !== undefined && !this.entitlements.has(action.feature);
        return [{ id: action.id, isBlocked: isLocked, label: isLocked ? `${action.title} · 요금제에 없음` : action.title, run: () => this.commands.runById(action.id) }];
      }),
      searchTags: async (query) => (await this.links.tags()).map(({ tag }) => tag).filter((tag) => tag.toLowerCase().includes(query.toLowerCase())).slice(0, 50),
      openTag: (tag) => this.commands.run(FindInFiles, { text: `tag:${tag}` }),
      resolveFile: (path) => this.fileUrl(path, uri) ?? path,
    };
  }

  openLink(target: string, from: Uri): void {
    if (isWebAddress(target)) return this.commands.run(OpenLink, { url: target });
    if (target.startsWith('#')) {
      // 아웃라인에서 `#태그`를 누르면 `#`이 붙어 온다. Markdown에서는 이 문서의 제목이다
      if (isOutline(from)) return this.commands.run(FindInFiles, { text: `tag:${target.slice(1)}` });
      return this.openLocation({ target: '', heading: decode(target.slice(1)) }, from);
    }
    const [path = '', heading] = target.split('#');
    this.openLocation({ target: path, heading }, from);
  }

  async findLinks(query: string): Promise<{ target: string; label: string; detail?: string }[]> {
    return Promise.all((await this.index.search(query)).map(async ({ uri, name, folder }) => ({ target: await this.index.linkTo(uri), label: name, detail: folder })));
  }
  saveFiles(files: File[], document: Uri): Promise<string[]> {
    return Promise.all(files.map(async (file) => this.files.saveAttachment(document, file.name || '붙여 넣은 파일', new Uint8Array(await file.arrayBuffer()))));
  }
  fileUrl(target: string, from: Uri | null = null): string | null {
    // 아직 주소가 없는 그림
    if (target === '') return null;
    return isWebAddress(target) ? target : workspaceFileUrl(this.index.resolveNow(target, from));
  }
  async cover(target: string, from: Uri, width: number): Promise<string> {
    const uri = await this.index.resolve(target, from);
    if (!uri) throw new AppError('not_found', '파일을 찾지 못했습니다');
    const { bytes } = await this.channel.call(ReadCover, { uri, width });
    // 주소가 아니라 내용을 담아 주므로, 다 쓴 뒤에 따로 치우지 않아도 된다
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error ?? new Error('그림을 읽지 못했습니다'));
      reader.readAsDataURL(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
    });
  }
  /** 열려 있으면 아직 저장하지 않은 것까지 */
  private async readText(uri: Uri): Promise<string> {
    return this.texts.get(uri)?.text ?? (await this.files.read(uri)).content;
  }
  /** 글 옆에 새 문서를 만들고 링크에 적을 이름을 돌려준다. 같은 이름이 있으면 번호를 붙인다 */
  private async createDocument(name: string, markdown: string, from: Uri): Promise<string | null> {
    try {
      const folder = parentOf(from);
      const taken = new Set((await this.files.list(folder)).map(({ uri }) => baseName(uri).toLowerCase()));
      const clean = name.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '') || '새 문서';
      const uri = joinPath(folder, freeName(`${clean}.md`, (candidate) => taken.has(candidate.toLowerCase())));
      await this.files.write(uri, markdown, null);
      return await this.index.linkTo(uri);
    } catch (error) {
      this.notifications.error(error, '새 문서를 만들지 못했습니다');
      return null;
    }
  }
  async rename(uri: Uri, title: string): Promise<boolean> {
    const to = joinPath(parentOf(uri), `${title}.${extensionOf(uri)}`);
    try {
      if (/[\\/:*?"<>|]/.test(title)) throw new AppError('invalid', '이름에 쓸 수 없는 글자가 있습니다');
      await this.files.move(uri, to);
      return true;
    } catch (error) {
      this.notifications.error(error, '이름을 바꾸지 못했습니다');
      return false;
    }
  }
  async copyAddress(uri: Uri, part: string): Promise<void> {
    await navigator.clipboard.writeText(`[[${await this.index.linkTo(uri)}#${part}]]`);
    this.notifications.info('주소를 복사했습니다', { detail: '다른 글에 붙이면 이 자리로 이어집니다' });
  }
  onFocusChange(focused: boolean): void {
    this.contextKeys.set(EditorFocusKey, focused);
  }
  measureLoad<T>(uri: Uri, load: () => Promise<T>): Promise<T> {
    return this.telemetry.flows.within(documentFlow(uri)).measure('editor.load', load);
  }
  /** 편집기가 하는 일을 문서 열기의 안에 둔다. 다 연 뒤의 일(글자 넣기)은 따로 남는다 */
  measureFor(uri: Uri): Measure {
    let isInside = false;
    return (name, work) => {
      // 안에서 또 재는 것은 바깥 것의 안에 저절로 놓인다
      const measures = isInside ? this.telemetry : this.telemetry.flows.within(documentFlow(uri));
      const before = isInside;
      isInside = true;
      try {
        return measures.measure(name.startsWith('editor.') ? name : `editor.${name}`, work);
      } finally {
        isInside = before;
      }
    };
  }

  private openLocation({ target, heading }: DocumentLocation, from: Uri): void {
    const open = async () => {
      const uri = target === '' ? from : await this.index.resolve(target, from);
      if (uri) {
        await this.editors.open({ uri, sourceId: null, anchor: heading ? anchorOf(uri, heading) : null });
        return;
      }
      const created = joinPath(parentOf(from), `${target}.md`);
      this.notifications.info(`「${target}」 문서가 없습니다`, {
        action: { label: '새로 만들기', run: () => void this.create(created).catch((error: unknown) => this.notifications.error(error)) },
      });
    };
    open().catch((error: unknown) => this.notifications.error(error));
  }
  private async create(uri: Uri): Promise<void> {
    await this.files.write(uri, '', null);
    await this.editors.open({ uri, sourceId: null, anchor: null });
  }
}
/** `#` 뒤에 적은 것이 가리키는 자리 */
function anchorOf(uri: Uri, part: string): Anchor {
  const page = Number(partOptions(part).get('page'));
  if (page > 0) return { kind: 'page', parts: [{ page, region: { x: 0, y: 0, width: 1, height: 0.01 } }] };
  if (isOutline(uri)) return { kind: 'node', nodeId: part.replace(/^\^/, ''), range: null };
  if (part.startsWith('^')) return { kind: 'quote', exact: part, prefix: ' ', suffix: '\n' };
  return { kind: 'quote', exact: part.split('#').at(-1)!, prefix: '# ', suffix: '\n' };
}
registerSingleton(IEditorHost, EditorHostService, [IEditorService, IFileService, ITextFileService, IDocumentIndex, ICommandService, INotificationService, IContextKeyService, ITelemetryService, IInstantiationService, ISearchIndexService, IEntitlementService, IWorkbenchChannel]);
