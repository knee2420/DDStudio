import type { PanelRegistry } from './panelRegistry';

export const WORKSPACE_LAYOUT_SCHEMA_VERSION = 1;

export type WorkspacePresetId = 'standard' | 'focus' | 'split-compare' | 'agent-collab';

export interface SidebarLayoutState {
  leftOpen: boolean;
  leftWidth: number;
  leftActiveView: string;
  rightOpen: boolean;
  rightWidth: number;
  bottomOpen: boolean;
  bottomHeight: number;
}

export interface DockviewGridNodeLike {
  type?: string;
  data?: {
    id?: string;
    views?: string[];
    activeView?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface DockviewPanelLike {
  id: string;
  contentComponent: string;
  title?: string;
  params?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface SerializedDockviewLike {
  grid: {
    root: DockviewGridNodeLike;
    width: number;
    height: number;
    orientation: string;
  };
  panels: Record<string, DockviewPanelLike>;
  activeGroup?: string;
  floatingGroups?: unknown[];
  popoutGroups?: unknown[];
  [key: string]: unknown;
}

export interface SerializedWorkspaceSnapshot {
  schemaVersion: number;
  sidebar: SidebarLayoutState;
  dockview?: SerializedDockviewLike;
}

export const DEFAULT_SIDEBAR_STATE: SidebarLayoutState = {
  leftOpen: true,
  leftWidth: 250,
  leftActiveView: 'explorer',
  rightOpen: false,
  rightWidth: 300,
  bottomOpen: false,
  bottomHeight: 190,
};

export interface WorkspacePresetSpec {
  id: WorkspacePresetId;
  label: string;
  description: string;
  sidebar: SidebarLayoutState;
}

export const LAYOUT_PRESETS: Record<WorkspacePresetId, WorkspacePresetSpec> = {
  standard: {
    id: 'standard',
    label: '기본 편집',
    description: '좌측 탐색 트리 + 중앙 문서 탭 그룹',
    sidebar: { ...DEFAULT_SIDEBAR_STATE },
  },
  focus: {
    id: 'focus',
    label: '집중 모드',
    description: '좌/우/하단 보조 패널을 모두 접고 중앙 작업에만 집중',
    sidebar: { ...DEFAULT_SIDEBAR_STATE, leftOpen: false, rightOpen: false, bottomOpen: false },
  },
  'split-compare': {
    id: 'split-compare',
    label: '비교 분할',
    description: '좌측 탐색기 + 중앙 2단 비교 분할 + 하단 인스펙터',
    sidebar: { ...DEFAULT_SIDEBAR_STATE, leftOpen: true, bottomOpen: true },
  },
  'agent-collab': {
    id: 'agent-collab',
    label: '에이전트 협업',
    description: '좌측 탐색기 + 중앙 편집기 + 우측 에이전트 보조 패널',
    sidebar: { ...DEFAULT_SIDEBAR_STATE, leftOpen: true, rightOpen: true },
  },
};

export function serializeWorkspaceSnapshot(snapshot: SerializedWorkspaceSnapshot): string {
  return JSON.stringify(
    {
      schemaVersion: WORKSPACE_LAYOUT_SCHEMA_VERSION,
      sidebar: snapshot.sidebar,
      dockview: snapshot.dockview,
    },
    null,
    2,
  );
}

export interface SafeParseResult {
  snapshot: SerializedWorkspaceSnapshot;
  recovered: boolean;
  droppedPanels: string[];
}

export function safeParseWorkspaceSnapshot(raw: string, registry?: PanelRegistry): SafeParseResult {
  const fallback: SerializedWorkspaceSnapshot = {
    schemaVersion: WORKSPACE_LAYOUT_SCHEMA_VERSION,
    sidebar: { ...DEFAULT_SIDEBAR_STATE },
  };
  try {
    const parsed = JSON.parse(raw) as Partial<SerializedWorkspaceSnapshot> | null;
    if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== WORKSPACE_LAYOUT_SCHEMA_VERSION) {
      return { snapshot: fallback, recovered: true, droppedPanels: [] };
    }

    const sidebar: SidebarLayoutState = {
      ...DEFAULT_SIDEBAR_STATE,
      ...(parsed.sidebar ?? {}),
    };

    const droppedPanels: string[] = [];
    let dockview = parsed.dockview;
    if (dockview && typeof dockview === 'object' && dockview.panels && registry) {
      const nextPanels: Record<string, DockviewPanelLike> = {};
      for (const [id, panel] of Object.entries(dockview.panels)) {
        if (panel && typeof panel.contentComponent === 'string' && registry.has(panel.contentComponent)) {
          nextPanels[id] = panel;
        } else {
          droppedPanels.push(id);
        }
      }
      if (droppedPanels.length > 0 && Object.keys(nextPanels).length === 0) {
        dockview = undefined;
      } else {
        dockview = { ...dockview, panels: nextPanels };
      }
    }

    return {
      snapshot: {
        schemaVersion: WORKSPACE_LAYOUT_SCHEMA_VERSION,
        sidebar,
        dockview,
      },
      recovered: droppedPanels.length > 0,
      droppedPanels,
    };
  } catch {
    return { snapshot: fallback, recovered: true, droppedPanels: [] };
  }
}
