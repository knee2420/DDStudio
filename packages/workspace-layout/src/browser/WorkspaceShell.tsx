import './dockviewTheme.css';
import './workspaceShell.css';
import { Button } from 'design-kit/core/inputs/button';
import { Tooltip } from 'design-kit/core/overlays/tooltip';
import {
  DockviewReact,
  type DockviewApi,
  type DockviewReadyEvent,
  type DockviewTheme,
  type IDockviewPanelProps,
} from 'dockview-react';
import { FolderTree, X } from 'lucide-react';
import {
  forwardRef,
  type MouseEvent as ReactMouseEvent,
  type FunctionComponent,
  type ReactNode,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { tinykeys } from 'tinykeys';
import {
  dispatchWorkspaceCommand,
  WORKSPACE_COMMANDS,
  type WorkspaceCommandContext,
  type WorkspaceCommandId,
} from '../common/commands';
import {
  DEFAULT_SIDEBAR_STATE,
  LAYOUT_PRESETS,
  safeParseWorkspaceSnapshot,
  serializeWorkspaceSnapshot,
  type SerializedWorkspaceSnapshot,
  type SidebarLayoutState,
  type WorkspacePresetId,
} from '../common/layoutSerializer';
import type { PanelRegistry } from '../common/panelRegistry';
import { ClosedTabsHistory, type TabMeta } from '../common/tabModel';
import type { WorkspaceServices } from '../common/workspaceServices';
import { ActivityBar, type ActivityBarItem } from './ActivityBar';
import { createCustomTab, TabAccentContext, type TabAccent, type TabParamsMeta } from './CustomTab';
import { createGroupHeaderActions } from './GroupHeaderActions';
import { keepScroll } from './keepScroll';
import { SidebarPane } from './SidebarPane';
import { createWorkspaceWatermark } from './WorkspaceWatermark';

export const workspaceTheme: DockviewTheme = {
  name: 'workspace',
  className: 'dockview-theme-workspace',
  dndTabIndicator: 'line',
  tabAnimation: 'smooth',
};

const DIRECTIONS = { center: 'within', left: 'left', right: 'right', top: 'above', bottom: 'below' } as const;

export interface OpenPanelOptions {
  panelId?: string;
  panelType: string;
  title?: string;
  resourceId?: string;
  params?: Record<string, unknown>;
  direction?: 'right' | 'below' | 'left' | 'above' | 'within';
  referenceGroupId?: string;
  preview?: boolean;
  pinned?: boolean;
  /** 보던 탭을 그대로 두고 뒤에서 연다 */
  inactive?: boolean;
}

export interface WorkspaceShellHandle {
  readonly dockviewApi: DockviewApi | null;
  readonly sidebar: SidebarLayoutState;
  readonly closedHistory: ClosedTabsHistory;
  openPanel: (options: OpenPanelOptions) => void;
  closePanel: (panelId: string) => Promise<void>;
  reopenClosedTab: () => void;
  splitRight: (sourcePanelId?: string) => void;
  splitDown: (sourcePanelId?: string) => void;
  togglePin: (panelId?: string) => void;
  floatActiveGroup: (groupOrPanelId?: string) => void;
  popoutActiveGroup: (groupOrPanelId?: string) => void;
  toggleLeftSidebar: (viewId?: string) => void;
  toggleRightSidebar: () => void;
  toggleBottomPanel: () => void;
  applyPreset: (presetId: WorkspacePresetId, rebuildPanels?: (api: DockviewApi) => void) => void;
  exportSnapshot: () => SerializedWorkspaceSnapshot;
  importSnapshot: (rawJson: string) => { recovered: boolean; droppedPanels: string[] };
  getCommandContext: () => WorkspaceCommandContext;
  executeCommand: (id: WorkspaceCommandId) => boolean;
}

export interface WorkspaceShellProps {
  registry: PanelRegistry;
  components: Record<string, FunctionComponent<IDockviewPanelProps>>;
  services?: WorkspaceServices;
  initialSidebar?: Partial<SidebarLayoutState>;
  activityItems?: ActivityBarItem[];
  /** 세로 줄의 맨 위. 앱 메뉴를 놓는다 */
  activityHeader?: ReactNode;
  activityFooter?: ReactNode;
  leftSidebarTitle?: string;
  leftSidebarContent?: (activeView: string) => ReactNode;
  /** 왼쪽 칸 맨 아래. 어느 화면을 보고 있어도 그대로 있다 */
  leftSidebarFooter?: ReactNode;
  rightSidebarTitle?: string;
  rightSidebarContent?: ReactNode;
  bottomPanelTitle?: string;
  bottomPanelContent?: ReactNode;
  enableKeybindings?: boolean;
  onReady?: (handle: WorkspaceShellHandle) => void;
  onSnapshotChange?: (snapshot: SerializedWorkspaceSnapshot, json: string) => void;
  onCommand?: (id: WorkspaceCommandId) => void;
  onCommandPaletteOpen?: () => void;
  onNewPanel?: () => void;
  /** 열린 탭이 없을 때 보일 것. 비우면 단축키 안내 */
  emptyContent?: ReactNode;
  /** 바깥에서 끌어 온 것을 탭 줄이나 칸에 놓을 때. direction이 within이면 그 칸의 탭으로. 패널의 내용이 스스로 받을 자리에서는 accepts가 false여야 그 위를 덮지 않는다 */
  externalDrop?: { accepts: (event: DragEvent) => boolean; onDrop: (data: DataTransfer, to: { groupId?: string; direction: 'within' | 'left' | 'right' | 'above' | 'below' }) => void };
  /** 탭 id 또는 문서 uri별 상단 강조 표시 (레이아웃 저장에 섞이지 않는다) */
  tabAccents?: ReadonlyMap<string, TabAccent>;
  className?: string;
}

export const WorkspaceShell = forwardRef<WorkspaceShellHandle, WorkspaceShellProps>(function WorkspaceShell(
  {
    registry,
    components,
    services,
    initialSidebar,
    activityItems,
    activityHeader,
    activityFooter,
    leftSidebarTitle = '탐색기',
    leftSidebarContent,
    leftSidebarFooter,
    rightSidebarTitle = '보조 패널',
    rightSidebarContent,
    bottomPanelTitle = '출력 · 상태',
    bottomPanelContent,
    enableKeybindings = true,
    onReady,
    onSnapshotChange,
    onCommand,
    onCommandPaletteOpen,
    onNewPanel,
    emptyContent,
    externalDrop,
    tabAccents,
    className,
  },
  ref,
) {
  const [sidebar, setSidebar] = useState<SidebarLayoutState>(() => ({
    ...DEFAULT_SIDEBAR_STATE,
    ...initialSidebar,
  }));
  const sidebarRef = useRef(sidebar);
  sidebarRef.current = sidebar;

  const apiRef = useRef<DockviewApi | null>(null);
  const historyRef = useRef(new ClosedTabsHistory(20));
  const seqRef = useRef(1);

  const emitSnapshot = useCallback(
    (nextSidebar = sidebarRef.current) => {
      const api = apiRef.current;
      const snapshot: SerializedWorkspaceSnapshot = {
        schemaVersion: 1,
        sidebar: nextSidebar,
        dockview: api ? (api.toJSON() as unknown as SerializedWorkspaceSnapshot['dockview']) : undefined,
      };
      const json = serializeWorkspaceSnapshot(snapshot);
      onSnapshotChange?.(snapshot, json);
      services?.onLayoutChange?.(json);
      return snapshot;
    },
    [onSnapshotChange, services],
  );

  const updateSidebar = useCallback(
    (updater: (prev: SidebarLayoutState) => SidebarLayoutState) => {
      setSidebar((prev) => {
        const next = updater(prev);
        sidebarRef.current = next;
        queueMicrotask(() => emitSnapshot(next));
        return next;
      });
    },
    [emitSnapshot],
  );

  const openPanel = useCallback(
    (options: OpenPanelOptions) => {
      const api = apiRef.current;
      if (!api) return;
      const def = registry.get(options.panelType);

      if (def?.singleton) {
        const existing = api.panels.find((p) => p.params?.__panelType === options.panelType);
        if (existing) {
          existing.focus();
          return;
        }
      }

      if (options.resourceId) {
        const duplicate = api.panels.find(
          (p) => (p.params as Record<string, unknown> | undefined)?.resourceId === options.resourceId,
        );
        if (duplicate) {
          duplicate.focus();
          return;
        }
      }

      // 저장본을 되살리면 번호가 처음부터 다시 시작하므로 이미 쓰는 id를 건너뛴다
      let id = options.panelId;
      while (!id || api.getPanel(id)) id = `${options.panelType}:${seqRef.current++}`;
      const baseParams = def?.defaultParams ? def.defaultParams() : {};
      const mergedParams: Record<string, unknown> & TabParamsMeta = {
        ...baseParams,
        ...options.params,
        __panelType: options.panelType,
        resourceId: options.resourceId,
        iconKey: def?.iconKey,
        pinned: options.pinned,
        preview: options.preview,
      };

      const targetGroup = options.referenceGroupId ? api.getGroup(options.referenceGroupId) : api.activeGroup;

      api.addPanel({
        id,
        component: options.panelType,
        title: options.title ?? def?.title ?? options.panelType,
        params: mergedParams,
        minimumWidth: def?.minWidth,
        minimumHeight: def?.minHeight,
        inactive: options.inactive && Boolean(api.activePanel),
        position: targetGroup
          ? { referenceGroup: targetGroup.id, direction: options.direction ?? 'within' }
          : undefined,
      });
      emitSnapshot();
    },
    [registry, emitSnapshot],
  );

  const closePanel = useCallback(
    async (panelId: string) => {
      const api = apiRef.current;
      const panel = api?.getPanel(panelId);
      if (!api || !panel) return;
      const params = (panel.params ?? {}) as Record<string, unknown> & TabParamsMeta;
      const meta: TabMeta = {
        panelId: panel.id,
        panelType: String(params.__panelType ?? panel.id.split(':')[0]),
        title: panel.title ?? panel.id,
        resourceId: typeof params.resourceId === 'string' ? params.resourceId : undefined,
        dirty: Boolean(params.dirty),
        pinned: Boolean(params.pinned),
        preview: Boolean(params.preview),
        params,
      };
      if (services?.onBeforeClose) {
        const ok = await services.onBeforeClose(panelId, meta);
        if (!ok) return;
      }
      historyRef.current.push({
        panelId: panel.id,
        panelType: meta.panelType,
        title: meta.title,
        resourceId: meta.resourceId,
        params,
        groupId: panel.group?.id,
        closedAt: Date.now(),
      });
      panel.api.close();
      emitSnapshot();
    },
    [services, emitSnapshot],
  );

  const reopenClosedTab = useCallback(() => {
    const entry = historyRef.current.pop();
    if (!entry) return;
    openPanel({
      panelId: entry.panelId,
      panelType: entry.panelType,
      title: entry.title,
      resourceId: entry.resourceId,
      params: entry.params,
      referenceGroupId: entry.groupId,
    });
  }, [openPanel]);

  const splitActive = useCallback(
    (direction: 'right' | 'below', sourcePanelId?: string) => {
      const api = apiRef.current;
      if (!api) return;
      const source = (sourcePanelId ? api.getPanel(sourcePanelId) : api.activePanel) ?? api.panels[0];
      if (!source) return;
      const params = (source.params ?? {}) as Record<string, unknown>;
      const panelType = String(params.__panelType ?? source.id.split(':')[0]);
      openPanel({
        panelType,
        title: `${source.title ?? panelType} (분할)`,
        params: { ...params, resourceId: undefined },
        direction,
        referenceGroupId: source.group?.id,
      });
    },
    [openPanel],
  );

  const togglePin = useCallback(
    (panelId?: string) => {
      const api = apiRef.current;
      const panel = panelId ? api?.getPanel(panelId) : api?.activePanel;
      if (!panel) return;
      const params = (panel.params ?? {}) as TabParamsMeta;
      panel.api.updateParameters({ pinned: !params.pinned });
      emitSnapshot();
    },
    [emitSnapshot],
  );

  const resolvePanelTarget = (groupOrPanelId?: string) => {
    const api = apiRef.current;
    if (!api) return undefined;
    if (groupOrPanelId) {
      return api.getPanel(groupOrPanelId) ?? api.getGroup(groupOrPanelId)?.activePanel;
    }
    return api.activePanel ?? api.panels[0];
  };

  const floatActiveGroup = useCallback(
    (groupOrPanelId?: string) => {
      const api = apiRef.current;
      const target = resolvePanelTarget(groupOrPanelId);
      if (!api || !target) return;
      api.addFloatingGroup(target, { width: 460, height: 340, x: 48, y: 48 });
      emitSnapshot();
    },
    [emitSnapshot],
  );

  const popoutActiveGroup = useCallback(
    (groupOrPanelId?: string) => {
      const api = apiRef.current;
      const target = resolvePanelTarget(groupOrPanelId);
      if (!api || !target) return;
      void api.addPopoutGroup(target, { popoutUrl: services?.popoutUrl });
    },
    [services],
  );

  const toggleLeftSidebar = useCallback(
    (viewId?: string) => {
      updateSidebar((prev) => {
        if (viewId && prev.leftActiveView !== viewId) {
          return { ...prev, leftOpen: true, leftActiveView: viewId };
        }
        return { ...prev, leftOpen: !prev.leftOpen };
      });
    },
    [updateSidebar],
  );

  const toggleRightSidebar = useCallback(() => {
    updateSidebar((prev) => ({ ...prev, rightOpen: !prev.rightOpen }));
  }, [updateSidebar]);

  const toggleBottomPanel = useCallback(() => {
    updateSidebar((prev) => ({ ...prev, bottomOpen: !prev.bottomOpen }));
  }, [updateSidebar]);

  const applyPreset = useCallback(
    (presetId: WorkspacePresetId, rebuildPanels?: (api: DockviewApi) => void) => {
      const preset = LAYOUT_PRESETS[presetId];
      updateSidebar(() => ({ ...preset.sidebar }));
      const api = apiRef.current;
      if (api && rebuildPanels) {
        api.clear();
        rebuildPanels(api);
        emitSnapshot(preset.sidebar);
      }
    },
    [updateSidebar, emitSnapshot],
  );

  const getCommandContext = useCallback((): WorkspaceCommandContext => {
    const api = apiRef.current;
    return {
      hasActiveTab: Boolean(api?.activePanel),
      canReopenClosedTab: historyRef.current.size > 0,
      groupCount: api?.groups.length ?? 0,
    };
  }, []);

  const executeCommand = useCallback(
    (id: WorkspaceCommandId): boolean => {
      const ok = dispatchWorkspaceCommand(id, getCommandContext(), {
        closeActiveTab: () => {
          const idToClose = apiRef.current?.activePanel?.id;
          if (idToClose) void closePanel(idToClose);
        },
        reopenClosedTab,
        splitRight: () => splitActive('right'),
        splitDown: () => splitActive('below'),
        togglePinActiveTab: () => togglePin(),
        focusNextGroup: () => apiRef.current?.activateNext(),
        toggleLeftSidebar: () => toggleLeftSidebar(),
        toggleRightSidebar,
        toggleBottomPanel,
        floatActiveGroup: () => floatActiveGroup(),
        popoutActiveGroup: () => popoutActiveGroup(),
        resetLayout: () => applyPreset('standard'),
      });
      if (ok) onCommand?.(id);
      return ok;
    },
    [
      getCommandContext,
      closePanel,
      reopenClosedTab,
      splitActive,
      togglePin,
      toggleLeftSidebar,
      toggleRightSidebar,
      toggleBottomPanel,
      floatActiveGroup,
      popoutActiveGroup,
      applyPreset,
      onCommand,
    ],
  );

  const handle: WorkspaceShellHandle = useMemo(
    () => ({
      get dockviewApi() {
        return apiRef.current;
      },
      get sidebar() {
        return sidebarRef.current;
      },
      closedHistory: historyRef.current,
      openPanel,
      closePanel,
      reopenClosedTab,
      splitRight: (id) => splitActive('right', id),
      splitDown: (id) => splitActive('below', id),
      togglePin,
      floatActiveGroup,
      popoutActiveGroup,
      toggleLeftSidebar,
      toggleRightSidebar,
      toggleBottomPanel,
      applyPreset,
      exportSnapshot: () => emitSnapshot(),
      importSnapshot: (rawJson: string) => {
        const res = safeParseWorkspaceSnapshot(rawJson, registry);
        setSidebar(res.snapshot.sidebar);
        sidebarRef.current = res.snapshot.sidebar;
        let recovered = res.recovered;
        if (apiRef.current && res.snapshot.dockview) {
          try {
            apiRef.current.fromJSON(res.snapshot.dockview as Parameters<DockviewApi['fromJSON']>[0]);
          } catch {
            // 배치가 깨졌으면 빈 화면으로 시작한다. 저장본 하나 때문에 앱이 켜지지 않으면 안 된다
            apiRef.current.clear();
            recovered = true;
          }
        }
        return { recovered, droppedPanels: res.droppedPanels };
      },
      getCommandContext,
      executeCommand,
    }),
    [
      openPanel,
      closePanel,
      reopenClosedTab,
      splitActive,
      togglePin,
      floatActiveGroup,
      popoutActiveGroup,
      toggleLeftSidebar,
      toggleRightSidebar,
      toggleBottomPanel,
      applyPreset,
      emitSnapshot,
      registry,
      getCommandContext,
      executeCommand,
    ],
  );

  useImperativeHandle(ref, () => handle, [handle]);

  const handleRef = useRef(handle);
  handleRef.current = handle;

  const dockHost = useRef<HTMLDivElement>(null);
  useEffect(() => keepScroll(dockHost.current!), []);
  /** 경계선을 두 번 누르면 양쪽을 같은 크기로 */
  const evenOut = (event: ReactMouseEvent) => {
    const sash = (event.target as Element).closest('.dv-sash');
    const view = sash?.closest('.dv-split-view-container');
    const api = apiRef.current;
    if (!sash || !view || !api) return;
    const isWide = view.classList.contains('dv-horizontal');
    const sizeOf = (element: Element) => element.getBoundingClientRect()[isWide ? 'width' : 'height'];
    const at = [...sash.parentElement!.children].indexOf(sash);
    const [before, after] = [...view.querySelectorAll(':scope > .dv-view-container > .dv-view')].slice(at, at + 2);
    if (!before || !after) return;
    const group = api.groups.find((each) => before.contains(each.element));
    const size = Math.round((sizeOf(before) + sizeOf(after)) / 2);
    group?.api.setSize(isWide ? { width: size } : { height: size });
  };

  useEffect(() => {
    if (!enableKeybindings) return;
    const map: Record<string, (e: KeyboardEvent) => void> = {};
    for (const cmd of WORKSPACE_COMMANDS) {
      if (!cmd.tinykeys) continue;
      map[cmd.tinykeys] = (e) => {
        e.preventDefault();
        handleRef.current.executeCommand(cmd.id);
      };
    }
    return tinykeys(window, map);
  }, [enableKeybindings]);

  /** 고정한 탭은 여러 개를 닫을 때 남는다. 하나씩 물어야 할 수 있어 차례로 닫는다 */
  const closeMany = useCallback(
    (panels: readonly { id: string; params?: Record<string, unknown> }[]) =>
      void (async () => {
        for (const { id, params } of [...panels]) if (!params?.pinned) await closePanel(id);
      })(),
    [closePanel],
  );

  const customTab = useMemo(
    () =>
      createCustomTab({
        onClosePanel: (id) => void closePanel(id),
        onCloseOthers: (keepId) => {
          const panel = apiRef.current?.getPanel(keepId);
          const group = panel?.group;
          if (!group) return;
          closeMany(group.panels.filter((p) => p.id !== keepId));
        },
        onCloseRight: (id) => {
          const panels = apiRef.current?.getPanel(id)?.group.panels ?? [];
          closeMany(panels.slice(panels.findIndex((p) => p.id === id) + 1));
        },
        onCloseAll: (id) => closeMany(apiRef.current?.getPanel(id)?.group.panels ?? []),
        onSplitDown: (id) => splitActive('below', id),
        onSplitRight: (id) => splitActive('right', id),
        onTogglePin: (id) => togglePin(id),
        onFloatGroup: (id) => floatActiveGroup(id),
        onPopoutGroup: (id) => popoutActiveGroup(id),
      }),
    [closePanel, closeMany, splitActive, togglePin, floatActiveGroup, popoutActiveGroup],
  );

  const rightHeaderActions = useMemo(
    () =>
      createGroupHeaderActions({
        onSplitRight: (groupId) => {
          const active = apiRef.current?.getGroup(groupId)?.activePanel;
          splitActive('right', active?.id);
        },
        onSplitDown: (groupId) => {
          const active = apiRef.current?.getGroup(groupId)?.activePanel;
          splitActive('below', active?.id);
        },
        onFloatGroup: (groupId) => floatActiveGroup(groupId),
        onPopoutGroup: (groupId) => popoutActiveGroup(groupId),
      }),
    [splitActive, floatActiveGroup, popoutActiveGroup],
  );

  const watermark = useMemo(
    () =>
      createWorkspaceWatermark({
        content: emptyContent,
        onNewPanel,
        onOpenCommandPalette: onCommandPaletteOpen,
      }),
    [emptyContent, onNewPanel, onCommandPaletteOpen],
  );

  const dropRef = useRef(externalDrop);
  dropRef.current = externalDrop;
  const isCovered = useRef(false);
  // dockview는 끌기가 끝난 것을 제 안에서 시작한 끌기만 듣는다. 바깥(파일 목록)에서 시작해 Esc로 그만두면 덮은 것이 남으므로 알려 준다
  useEffect(() => {
    const uncover = () => {
      if (!isCovered.current) return;
      isCovered.current = false;
      for (const zone of dockHost.current?.querySelectorAll('.dv-drop-target-dropzone') ?? []) zone.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    };
    // 끌던 것이 화면에서 사라지면 dragend가 오지 않는다. 단추를 뗀 채 움직이면 끝난 것이다
    const onPointerMove = ({ buttons }: PointerEvent) => {
      if (buttons === 0) uncover();
    };
    window.addEventListener('dragend', uncover, true);
    window.addEventListener('pointermove', onPointerMove, true);
    return () => {
      window.removeEventListener('dragend', uncover, true);
      window.removeEventListener('pointermove', onPointerMove, true);
    };
  }, []);
  const handleDockviewReady = useCallback(
    (event: DockviewReadyEvent) => {
      apiRef.current = event.api;
      event.api.onDidActivePanelChange((e) => services?.onActivePanelChange?.(e.panel?.id));
      event.api.onDidLayoutChange(() => emitSnapshot());
      const takes = (native: Event): native is DragEvent => native instanceof DragEvent && dropRef.current?.accepts(native) === true;
      event.api.onUnhandledDragOver((over) => {
        if (!takes(over.nativeEvent)) return;
        isCovered.current = true;
        over.accept();
      });
      event.api.onDidDrop(({ nativeEvent, group, position }) => {
        if (takes(nativeEvent) && nativeEvent.dataTransfer) dropRef.current?.onDrop(nativeEvent.dataTransfer, { groupId: group?.id, direction: DIRECTIONS[position] });
      });
      onReady?.(handleRef.current);
    },
    [services, emitSnapshot, onReady],
  );

  const resolvedActivityItems: ActivityBarItem[] = activityItems ?? [
    { id: 'explorer', label: leftSidebarTitle, icon: <FolderTree size={16} /> },
  ];

  return (
    <Tooltip.Provider delay={250}>
      <div className={className ? `dd-ws-shell ${className}` : 'dd-ws-shell'} data-dd-kit>
        <ActivityBar
          items={resolvedActivityItems}
          activeId={sidebar.leftActiveView}
          open={sidebar.leftOpen}
          onSelect={toggleLeftSidebar}
          headerItems={activityHeader}
          footerItems={activityFooter}
        />

        {sidebar.leftOpen && leftSidebarContent && (
          <SidebarPane
            side="left"
            title={resolvedActivityItems.find((i) => i.id === sidebar.leftActiveView)?.label ?? leftSidebarTitle}
            width={sidebar.leftWidth}
            onClose={() => updateSidebar((prev) => ({ ...prev, leftOpen: false }))}
            onResize={(leftWidth) => updateSidebar((prev) => ({ ...prev, leftWidth }))}
            footer={leftSidebarFooter}
          >
            {leftSidebarContent(sidebar.leftActiveView)}
          </SidebarPane>
        )}

        <div className="dd-ws-center">
          <div ref={dockHost} className="dd-ws-dock-host" onDoubleClick={evenOut}>
            <TabAccentContext.Provider value={tabAccents}>
              <DockviewReact
                theme={workspaceTheme}
                components={components}
                defaultTabComponent={customTab}
                rightHeaderActionsComponent={rightHeaderActions}
                watermarkComponent={watermark}
                onReady={handleDockviewReady}
              />
            </TabAccentContext.Provider>
          </div>

          {sidebar.bottomOpen && bottomPanelContent && (
            <section className="dd-ws-bottom" style={{ height: `${sidebar.bottomHeight}px` }} aria-label={bottomPanelTitle}>
              <div className="dd-ws-sidebar-header">
                <span>{bottomPanelTitle}</span>
                <Button size="xs" variant="ghost" aria-label={`${bottomPanelTitle} 닫기`} onClick={toggleBottomPanel}>
                  <X size={13} />
                </Button>
              </div>
              <div className="dd-ws-bottom-body">{bottomPanelContent}</div>
            </section>
          )}
        </div>

        {sidebar.rightOpen && rightSidebarContent && (
          <SidebarPane
            side="right"
            title={rightSidebarTitle}
            width={sidebar.rightWidth}
            onClose={toggleRightSidebar}
            onResize={(rightWidth) => updateSidebar((prev) => ({ ...prev, rightWidth }))}
          >
            {rightSidebarContent}
          </SidebarPane>
        )}
      </div>
    </Tooltip.Provider>
  );
});
