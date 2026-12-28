import type { Uri } from 'contracts';
import type { DocumentLocation, EditorServices, Measure } from 'editor-blocknote';
import { joinPath, parentOf } from '../../../../base/common/path';
import type { EditorHost } from '../../../../editor/browser/editorPane';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey';
import { workspaceFileUrl } from '../../../../platform/files/common/files';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { documentFlow, ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { OpenLink } from '../../../common/links';
import { EditorFocusKey } from '../../../common/contextkeys';
import { IDocumentIndex } from '../../files/common/documentIndex';
import { IFileService } from '../../files/common/fileService';
import { ITextFileService } from '../../textfile/common/textfiles';
import { IEditorService } from '../common/editorService';

const isWebAddress = (target: string) => /^[a-z][a-z\d+.-]*:/i.test(target);

/** 편집기가 부탁하는 일을 앱의 서비스에 잇는다 */
export const IEditorHost = createServiceIdentifier<EditorHost>('editorHost');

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
  ) {}

  services(uri: Uri): EditorServices {
    return {
      language: 'ko',
      currentDocument: this.index.resolveNow(uri, null),
      searchDocuments: async (query) => (await Promise.all((await this.index.search(query)).map(async (found) => ({ target: await this.index.linkTo(found.uri), detail: found.folder })))),
      openDocument: (location) => this.openLocation(location, uri),
      readDocument: async (target) => {
        const found = await this.index.resolve(target, uri);
        if (!found) return null;
        return this.texts.get(found)?.text ?? (await this.files.read(found)).content;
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
      saveFile: async (file) => (await this.saveFiles([file], uri))[0]!,
      resolveFile: (path) => this.fileUrl(path, uri) ?? path,
    };
  }

  openLink(target: string, from: Uri): void {
    if (isWebAddress(target)) return this.commands.run(OpenLink, { url: target });
    if (target.startsWith('#')) return;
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
    return isWebAddress(target) ? target : workspaceFileUrl(this.index.resolveNow(target, from));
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
        await this.editors.open({ uri, sourceId: null, anchor: heading ? { kind: 'quote', exact: heading, prefix: '# ', suffix: '\n' } : null });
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
registerSingleton(IEditorHost, EditorHostService, [IEditorService, IFileService, ITextFileService, IDocumentIndex, ICommandService, INotificationService, IContextKeyService, ITelemetryService]);
