import {
  createPanelRegistry,
  safeParseWorkspaceSnapshot,
  serializeWorkspaceSnapshot,
  type PanelRegistry,
  type SidebarLayoutState,
  type TabMeta,
} from 'workspace-layout';
import type { WorkspaceShellHandle } from 'workspace-layout/react';
import { Debouncer, Deferred } from '../../base/common/async';
import { Emitter, onUnexpectedError, type Event } from '../../base/common/event';
import { Disposable, toDisposable, type IDisposable } from '../../base/common/lifecycle';
import { ObservableValue, type IObservable } from '../../base/common/observable';
import { registerSingleton } from '../../platform/instantiation/common/extensions';
import { createServiceIdentifier } from '../../platform/instantiation/common/instantiation';
import { IWorkbenchChannel } from '../../platform/ipc/common/channels';
import type { IContractChannel } from '../../platform/ipc/common/ipc';
import { LoadLayout, SaveLayout } from '../../platform/layout/common/layout';
import { ILifecycleService } from '../../platform/lifecycle/common/lifecycle';
import { getPanels, getViews } from '../common/views';
import { IWorkspaceService } from '../services/workspace/common/workspace';

export interface TabInfo {
  id: string;
  type: string;
  title: string;
  /** 탭을 열 때 넘긴 값 */
  params: Readonly<Record<string, unknown>>;
  /** 나눠진 칸의 번호 */
  group: string;
}

export interface OpenTabOptions {
  type: string;
  title: string;
  params?: Record<string, unknown>;
  /** 옆 칸에 연다 */
  beside?: boolean;
  /** 보던 탭을 그대로 두고 뒤에서 연다 */
  background?: boolean;
  /** 이 칸에 연다 */
  group?: string;
  /** 그 칸의 어느 쪽에. 비우면 탭으로 */
  direction?: 'within' | 'left' | 'right' | 'above' | 'below';
}

export interface PanelsState {
  leftOpen: boolean;
  leftView: string;
  rightOpen: boolean;
  rightView: string;
}

/** 틀의 자리. 무엇이 어디에 열려 있는지 알고, 껐다 켜도 되살린다 */
export const ILayoutService = createServiceIdentifier<ILayoutService>('layoutService');
export interface ILayoutService {
  /** state.panels */
  readonly panels: IObservable<PanelsState>;
  /** state.tab */
  readonly tabs: IObservable<readonly TabInfo[]>;
  readonly activeTab: IObservable<TabInfo | null>;
  readonly onDidCloseTab: Event<TabInfo>;
  /** 이 폴더의 지난 레이아웃을 되살렸는지 */
  readonly restored: IObservable<boolean>;
  /** 화면마다 껐다 켜도 남길 것. 펼쳐 둔 폴더 같은 것 */
  viewState(id: string): unknown;
  setViewState(id: string, state: unknown): void;
  toggleLeft(): void;
  showView(id: string): void;
  toggleView(id: string): void;
  toggleRight(): void;
  openTab(options: OpenTabOptions): Promise<string>;
  activateTab(id: string): void;
  /** 닫기 전에 할 일이 막으면 false */
  closeTab(id: string): Promise<boolean>;
  updateTab(id: string, change: { title?: string; params?: Record<string, unknown> }): void;
  splitTab(id: string, direction: 'right' | 'below'): void;
  reopenTab(): void;
  /** 같은 칸에서 옆 탭으로. 끝이면 처음으로 돈다 */
  stepTab(step: 1 | -1): void;
  /** 같은 칸의 n번째 탭으로. 0부터, -1은 마지막 */
  goToTab(index: number): void;
  togglePin(): void;
  onWillCloseTab(participant: (tab: TabInfo) => boolean | Promise<boolean>): IDisposable;

  // 틀을 그리는 쪽(workbench.tsx)만 부른다
  readonly registry: PanelRegistry;
  attach(handle: WorkspaceShellHandle): void;
  mayClose(id: string, meta: TabMeta | undefined): Promise<boolean>;
  layoutChanged(): void;
}

const SAVE_DELAY = 400;

class LayoutService extends Disposable implements ILayoutService {
  readonly panels = new ObservableValue<PanelsState>({ leftOpen: true, leftView: getViews('left')[0]?.id ?? '', rightOpen: false, rightView: getViews('right')[0]?.id ?? '' });
  readonly tabs = new ObservableValue<readonly TabInfo[]>([]);
  readonly activeTab = new ObservableValue<TabInfo | null>(null);
  private readonly closed = this.register(new Emitter<TabInfo>());
  readonly onDidCloseTab = this.closed.event;
  readonly registry = createPanelRegistry(getPanels().map(({ type, title, icon, singleton }) => ({ panelType: type, title, iconKey: icon, singleton })));
  private readonly ready = new Deferred<WorkspaceShellHandle>();
  private shell: WorkspaceShellHandle | undefined;
  private readonly participants = new Set<(tab: TabInfo) => boolean | Promise<boolean>>();
  private readonly saving = this.register(new Debouncer(SAVE_DELAY));
  /** 되살리는 동안의 변화는 저장하지 않는다 */
  readonly restored = new ObservableValue(false);
  private viewStates: Record<string, unknown> = {};
  private nextTab = 1;

  constructor(
    private readonly channel: IContractChannel,
    private readonly workspaces: IWorkspaceService,
    lifecycle: ILifecycleService,
  ) {
    super();
    this.register(workspaces.onDidOpen(() => void this.restore().catch(onUnexpectedError)));
    this.register(workspaces.onWillLeave(() => this.saving.flush()));
    this.register(
      lifecycle.onWillClose(async () => {
        await this.saving.flush();
        return true;
      }),
    );
  }

  attach(handle: WorkspaceShellHandle): void {
    this.shell = handle;
    const api = handle.dockviewApi!;
    api.onDidRemovePanel((panel) => {
      const tab = this.tabs.get().find(({ id }) => id === panel.id);
      if (tab) this.closed.fire(tab);
    });
    this.ready.resolve(handle);
    this.layoutChanged();
  }

  layoutChanged(): void {
    const api = this.shell?.dockviewApi;
    if (!this.shell || !api) return;
    const tabs = api.panels.map((panel): TabInfo => {
      const params = (panel.params ?? {}) as Record<string, unknown>;
      return { id: panel.id, type: String(params['__panelType']), title: panel.title ?? '', params, group: panel.group.id };
    });
    if (!sameTabs(tabs, this.tabs.get())) this.tabs.set(tabs);
    const active = this.tabs.get().find(({ id }) => id === api.activePanel?.id) ?? null;
    this.activeTab.set(active);
    const { leftOpen, leftActiveView, rightOpen } = this.shell.sidebar;
    this.setPanels({ leftOpen, leftView: leftActiveView, rightOpen });
    this.scheduleSave();
  }

  viewState(id: string): unknown {
    return this.viewStates[id];
  }
  setViewState(id: string, state: unknown): void {
    this.viewStates = { ...this.viewStates, [id]: state };
    this.scheduleSave();
  }
  private scheduleSave(): void {
    if (this.restored.get() && !this.workspaces.switching) this.saving.schedule(() => this.save());
  }

  toggleLeft(): void {
    this.shell?.toggleLeftSidebar();
  }
  toggleRight(): void {
    this.shell?.toggleRightSidebar();
  }
  showView(id: string): void {
    const { leftOpen, leftView } = this.panels.get();
    if (getViews('left').some((view) => view.id === id)) {
      if (!leftOpen || leftView !== id) this.shell?.toggleLeftSidebar(id);
      return;
    }
    this.setPanels({ rightView: id });
    if (!this.shell?.sidebar.rightOpen) this.toggleRight();
    else this.layoutChanged();
  }
  toggleView(id: string): void {
    const { leftOpen, leftView, rightOpen, rightView } = this.panels.get();
    if (leftOpen && leftView === id) this.toggleLeft();
    else if (rightOpen && rightView === id) this.toggleRight();
    else this.showView(id);
  }

  async openTab({ type, title, params = {}, beside = false, background = false, group, direction }: OpenTabOptions): Promise<string> {
    const shell = await this.ready.promise;
    const api = shell.dockviewApi!;
    let id: string;
    do id = `${type}-${Date.now().toString(36)}-${this.nextTab++}`;
    while (api.getPanel(id));
    // 이미 나눠져 있으면 새로 나누지 않고 다른 칸을 쓴다
    const other = beside ? api.groups.find((candidate) => candidate.id !== api.activeGroup?.id && candidate.api.location.type === 'grid') : undefined;
    shell.openPanel({
      panelId: id,
      panelType: type,
      title,
      params,
      inactive: background,
      referenceGroupId: group ?? other?.id,
      direction: direction ?? (beside && !other && api.panels.length > 0 ? 'right' : 'within'),
    });
    this.layoutChanged();
    const singleton = getPanels().find((panel) => panel.type === type)?.singleton;
    return singleton ? (this.tabs.get().find((tab) => tab.type === type)?.id ?? id) : id;
  }

  activateTab(id: string): void {
    this.shell?.dockviewApi?.getPanel(id)?.api.setActive();
    this.layoutChanged();
  }
  async closeTab(id: string): Promise<boolean> {
    await this.shell?.closePanel(id);
    return !this.shell?.dockviewApi?.getPanel(id);
  }
  updateTab(id: string, { title, params }: { title?: string; params?: Record<string, unknown> }): void {
    const panel = this.shell?.dockviewApi?.getPanel(id);
    if (!panel) return;
    if (title !== undefined && title !== panel.title) panel.api.setTitle(title);
    if (params && Object.entries(params).some(([key, value]) => panel.params?.[key] !== value)) panel.api.updateParameters(params);
    this.layoutChanged();
  }
  splitTab(id: string, direction: 'right' | 'below'): void {
    if (direction === 'right') this.shell?.splitRight(id);
    else this.shell?.splitDown(id);
  }
  reopenTab(): void {
    this.shell?.reopenClosedTab();
  }

  stepTab(step: 1 | -1): void {
    const panel = this.shell?.dockviewApi?.activePanel;
    const panels = panel?.group.panels ?? [];
    if (panel) this.activateTab(panels[(panels.indexOf(panel) + step + panels.length) % panels.length]!.id);
  }
  goToTab(index: number): void {
    const panel = this.shell?.dockviewApi?.activePanel?.group.panels.at(index);
    if (panel) this.activateTab(panel.id);
  }
  togglePin(): void {
    this.shell?.togglePin();
  }

  onWillCloseTab(participant: (tab: TabInfo) => boolean | Promise<boolean>): IDisposable {
    this.participants.add(participant);
    return toDisposable(() => this.participants.delete(participant));
  }
  async mayClose(id: string): Promise<boolean> {
    const tab = this.tabs.get().find((item) => item.id === id);
    if (!tab) return true;
    for (const participant of this.participants) if (!(await participant(tab))) return false;
    return true;
  }

  private setPanels(change: Partial<PanelsState>): void {
    const before = this.panels.get();
    if (Object.entries(change).some(([key, value]) => before[key as keyof PanelsState] !== value)) this.panels.set({ ...before, ...change });
  }

  private async restore(): Promise<void> {
    this.restored.set(false);
    const shell = await this.ready.promise;
    try {
      const [panels, tabs] = await Promise.all((['panels', 'tabs'] as const).map(async (kind) => (await this.channel.call(LoadLayout, { kind })).content));
      const views = getViews('left');
      const saved = (panels?.['sidebar'] ?? {}) as Partial<SidebarLayoutState>;
      const leftActiveView = views.some((view) => view.id === saved.leftActiveView) ? saved.leftActiveView! : (views[0]?.id ?? '');
      const { snapshot } = safeParseWorkspaceSnapshot(JSON.stringify({ schemaVersion: 1, sidebar: { rightWidth: 380, ...saved, leftActiveView }, dockview: tabs?.['dockview'] }), this.registry);
      shell.dockviewApi!.clear();
      shell.importSnapshot(serializeWorkspaceSnapshot(snapshot));
      this.viewStates = (panels?.['views'] as Record<string, unknown> | undefined) ?? {};
      const rightView = panels?.['rightView'];
      this.setPanels({ rightView: getViews('right').find((view) => view.id === rightView)?.id ?? getViews('right')[0]?.id ?? '' });
    } finally {
      this.restored.set(true);
      this.layoutChanged();
    }
  }

  private async save(): Promise<void> {
    // 폴더가 막 바뀌었으면 옛 자리를 새 폴더에 적지 않는다
    if (!this.shell || !this.restored.get() || this.workspaces.switching) return;
    const { sidebar } = this.shell;
    const dockview = this.shell.dockviewApi!.toJSON() as unknown as Record<string, unknown>;
    await Promise.all([
      this.channel.call(SaveLayout, { kind: 'panels', content: { sidebar, rightView: this.panels.get().rightView, views: this.viewStates } }),
      this.channel.call(SaveLayout, { kind: 'tabs', content: { dockview } }),
    ]);
  }
}
registerSingleton(ILayoutService, LayoutService, [IWorkbenchChannel, IWorkspaceService, ILifecycleService]);

const sameTabs = (a: readonly TabInfo[], b: readonly TabInfo[]) =>
  a.length === b.length && a.every((tab, index) => tab.id === b[index]!.id && tab.title === b[index]!.title && tab.group === b[index]!.group && tab.params === b[index]!.params);
