import type { Target, TaskId, Uri } from 'contracts';
import { Debouncer } from '../../../../base/common/async';
import { Emitter, onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { baseName, extensionOf, isInside, movedPath } from '../../../../base/common/path';
import type { IDocumentView } from '../../../../editor/common/documentView';
import { editorRegistry, formatRegistry } from '../../../../editor/common/editorRegistry';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { LoadLayout, SaveLayout } from '../../../../platform/layout/common/layout';
import { APP_FLOW, documentFlow, ITelemetryService, WORKSPACE_FLOW } from '../../../../platform/telemetry/common/telemetry';
import { ILayoutService, type TabInfo } from '../../../browser/layout';
import { DocumentEditableKey, DocumentOpenKey, TabOpenKey } from '../../../common/contextkeys';
import { IFileService } from '../../files/common/fileService';
import { IWorkspaceService } from '../../workspace/common/workspace';
import { CloseDocument, IEditorService, OpenDocument, type DocumentTab, type Reveal } from '../common/editorService';

export const DOCUMENT_PANEL = 'document';
const MAX_RECENT = 30;

const toTab = (tab: TabInfo): DocumentTab => ({ tabId: tab.id, uri: (tab.params['uri'] as Uri | undefined) ?? null, sourceId: (tab.params['sourceId'] as string | undefined) ?? null });

class EditorService extends Disposable implements IEditorService {
  readonly tabs = new ObservableValue<readonly DocumentTab[]>([]);
  readonly active = new ObservableValue<DocumentTab | null>(null);
  readonly activeView = new ObservableValue<IDocumentView | null>(null);
  readonly recent = new ObservableValue<readonly Uri[]>([]);
  private readonly opened = this.register(new Emitter<{ tab: DocumentTab; by: TaskId | null }>());
  readonly onDidOpen = this.opened.event;
  private readonly closed = this.register(new Emitter<DocumentTab>());
  readonly onDidClose = this.closed.event;
  private readonly reveals = new Map<string, ObservableValue<Reveal | null>>();
  private readonly views = new Map<string, IDocumentView>();
  private readonly savingRecent = this.register(new Debouncer(300));

  constructor(
    private readonly layout: ILayoutService,
    private readonly files: IFileService,
    private readonly contextKeys: IContextKeyService,
    private readonly channel: IContractChannel,
    workspaces: IWorkspaceService,
    private readonly telemetry: ITelemetryService,
  ) {
    super();
    this.register(layout.tabs.onDidChange(() => this.refresh()));
    this.register(layout.activeTab.onDidChange(() => this.refresh()));
    this.register(
      layout.onDidCloseTab((tab) => {
        this.views.delete(tab.id);
        this.reveals.delete(tab.id);
        if (tab.type !== DOCUMENT_PANEL) return;
        const closing = toTab(tab);
        if (closing.uri !== null) this.telemetry.flows.cancel(documentFlow(closing.uri));
        const same = (other: TabInfo) => other.id !== tab.id && other.type === DOCUMENT_PANEL && other.params['uri'] === tab.params['uri'] && other.params['sourceId'] === tab.params['sourceId'];
        if (!layout.tabs.get().some(same)) this.closed.fire(closing);
      }),
    );
    this.register(
      files.onDidMove(({ from, to }) => {
        for (const { tabId, uri } of this.tabs.get()) {
          if (uri === null || !isInside(uri, from)) continue;
          const next = movedPath(uri, from, to);
          layout.updateTab(tabId, { title: baseName(next), params: { uri: next } });
        }
        this.setRecent(this.recent.get().map((uri) => movedPath(uri, from, to)));
      }),
    );
    this.register(
      files.onDidTrash((uris) => {
        for (const { tabId, uri } of this.tabs.get()) if (uri !== null && uris.some((gone) => isInside(uri, gone))) void layout.closeTab(tabId).catch(onUnexpectedError);
        this.setRecent(this.recent.get().filter((uri) => !uris.some((gone) => isInside(uri, gone))));
      }),
    );
    this.register(
      workspaces.onDidOpen(() => {
        void channel
          .call(LoadLayout, { kind: 'recent' })
          .then(({ content }) => this.recent.set(Array.isArray(content?.['uris']) ? (content['uris'] as Uri[]) : []))
          .catch(onUnexpectedError);
      }),
    );
    this.refresh();
  }

  async open({ uri, sourceId, anchor }: Pick<Target, 'uri' | 'sourceId' | 'anchor'>, { beside = false, background = false, by = null, place }: NonNullable<Parameters<IEditorService['open']>[1]> = {}): Promise<string> {
    if (uri === null && sourceId === null) throw new AppError('invalid', '문서나 자료 가운데 하나는 있어야 합니다');
    const group = this.layout.activeTab.get()?.group;
    const found = this.layout.tabs
      .get()
      .filter((tab) => tab.type === DOCUMENT_PANEL && (uri !== null ? tab.params['uri'] === uri : tab.params['sourceId'] === sourceId))
      // 나란히 보려는데 같은 칸에 있으면 새로 연다. 아니면 보고 있는 칸의 것부터 쓴다
      .sort((a, b) => Number(b.group === group) - Number(a.group === group))
      .find((tab) => (place ? place.direction === 'within' && tab.group === place.groupId : !beside || tab.group !== group));
    let tabId = found?.id;
    if (tabId === undefined) {
      // 뒤에 연 탭은 앞으로 올 때 그리므로 그때 잰다
      if (uri !== null && !background) this.beginOpening(uri, 'open');
      if (uri !== null) await this.exists(uri);
      // 확인하는 사이에 같은 것을 또 열었으면 그 탭을 쓴다
      const same = beside || place ? undefined : this.layout.tabs.get().find((tab) => tab.type === DOCUMENT_PANEL && (uri !== null ? tab.params['uri'] === uri : tab.params['sourceId'] === sourceId));
      if (same) {
        if (!background) this.layout.activateTab(same.id);
        if (anchor) this.reveal(same.id).set({ anchor });
        return same.id;
      }
      tabId = await this.layout.openTab({ type: DOCUMENT_PANEL, title: uri !== null ? baseName(uri) : '자료', params: uri !== null ? { uri } : { sourceId }, beside, background, ...(place && { group: place.groupId, direction: place.direction }) });
      this.opened.fire({ tab: { tabId, uri, sourceId }, by });
    } else if (!background) this.layout.activateTab(tabId);
    if (anchor) this.reveal(tabId).set({ anchor });
    if (uri !== null && by === null) this.setRecent([uri, ...this.recent.get().filter((other) => other !== uri)]);
    return tabId;
  }

  async close(uri: Uri): Promise<boolean> {
    const results = await Promise.all(this.tabs.get().filter((tab) => tab.uri === uri).map((tab) => this.layout.closeTab(tab.tabId)));
    return results.every(Boolean);
  }

  revealOf(tabId: string): ObservableValue<Reveal | null> {
    return this.reveal(tabId);
  }
  viewOf(tabId: string): IDocumentView | null {
    return this.views.get(tabId) ?? null;
  }
  setView(tabId: string, view: IDocumentView | null): void {
    const uri = this.tabs.get().find((tab) => tab.tabId === tabId)?.uri;
    if (view && uri != null) this.telemetry.flows.finish(documentFlow(uri));
    if (view) this.views.set(tabId, view);
    else this.views.delete(tabId);
    this.refresh();
  }

  /** 없는 파일을 빈 탭으로 열지 않게 먼저 본다 */
  private async exists(uri: Uri): Promise<void> {
    const flow = documentFlow(uri);
    const entry = await this.telemetry.flows.within(flow).measure('files.exists', () => this.files.find(uri));
    if (entry?.kind === 'file') return;
    const error = new AppError('not_found', uri);
    this.telemetry.flows.fail(flow, error);
    throw error;
  }

  /** 문서 열기를 재기 시작한다. 편집기가 준비되어 글이 보이면(`setView`) 끝난다 */
  private beginOpening(uri: Uri, by: 'open' | 'shown'): void {
    const { flows } = this.telemetry;
    if (flows.get(documentFlow(uri)) || !(editorRegistry.forUri(uri) || formatRegistry.forUri(uri))) return;
    // 켜거나 폴더를 바꾸면서 되살린 탭은 그 흐름의 안에 둔다
    const parent = by === 'shown' ? (flows.get(WORKSPACE_FLOW) ?? flows.get(APP_FLOW)) : undefined;
    flows.begin(documentFlow(uri), 'editor.open', { attributes: { by, format: extensionOf(uri) }, ...(parent && { parent }) });
  }

  private reveal(tabId: string): ObservableValue<Reveal | null> {
    let value = this.reveals.get(tabId);
    if (!value) this.reveals.set(tabId, (value = new ObservableValue<Reveal | null>(null)));
    return value;
  }

  private refresh(): void {
    const tabs = this.layout.tabs.get().filter((tab) => tab.type === DOCUMENT_PANEL).map(toTab);
    const same = (a: DocumentTab | undefined, b: DocumentTab | undefined) => a?.tabId === b?.tabId && a?.uri === b?.uri && a?.sourceId === b?.sourceId;
    const before = this.tabs.get();
    if (tabs.length !== before.length || tabs.some((tab, index) => !same(tab, before[index]))) this.tabs.set(tabs);
    const current = this.layout.activeTab.get();
    const active = tabs.find((tab) => tab.tabId === current?.id);
    if (!same(active, this.active.get() ?? undefined)) {
      if (active?.uri != null && !this.views.has(active.tabId)) this.beginOpening(active.uri, 'shown');
      this.active.set(active ?? null);
    }
    this.activeView.set(active ? this.viewOf(active.tabId) : null);
    this.contextKeys.set(TabOpenKey, current !== null);
    this.contextKeys.set(DocumentOpenKey, active?.uri != null);
    this.contextKeys.set(DocumentEditableKey, active?.uri != null && editorRegistry.forUri(active.uri) !== undefined);
  }

  private setRecent(uris: readonly Uri[]): void {
    this.recent.set(uris.slice(0, MAX_RECENT));
    this.savingRecent.schedule(() => this.channel.call(SaveLayout, { kind: 'recent', content: { uris: [...this.recent.get()] } }));
  }
}
registerSingleton(IEditorService, EditorService, [ILayoutService, IFileService, IContextKeyService, IWorkbenchChannel, IWorkspaceService, ITelemetryService]);

registerAction(OpenDocument, { title: '문서 열기', palette: false }, async (accessor, { target, beside }) => ({ tab: await accessor.get(IEditorService).open(target, { beside }) }));
registerAction(
  CloseDocument,
  { title: '탭 닫기', keybinding: 'Ctrl+W', when: 'tabOpen', menus: [{ id: MenuId.AppFile, group: '4_close', order: 1 }] },
  async (accessor, input) => {
    if (input) return { closed: await accessor.get(IEditorService).close(input.uri) };
    const layout = accessor.get(ILayoutService);
    const tab = layout.activeTab.get();
    return { closed: tab ? await layout.closeTab(tab.id) : false };
  },
);
