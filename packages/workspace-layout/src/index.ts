export {
  createPanelRegistry,
  type PanelDefinition,
  type PanelIconKey,
  type PanelRegistry,
} from './common/panelRegistry';
export { type WorkspaceServices } from './common/workspaceServices';
export {
  ClosedTabsHistory,
  findTabByResource,
  type ClosedTabEntry,
  type TabMeta,
} from './common/tabModel';
export {
  DEFAULT_SIDEBAR_STATE,
  LAYOUT_PRESETS,
  safeParseWorkspaceSnapshot,
  serializeWorkspaceSnapshot,
  WORKSPACE_LAYOUT_SCHEMA_VERSION,
  type DockviewGridNodeLike,
  type DockviewPanelLike,
  type SafeParseResult,
  type SerializedDockviewLike,
  type SerializedWorkspaceSnapshot,
  type SidebarLayoutState,
  type WorkspacePresetId,
  type WorkspacePresetSpec,
} from './common/layoutSerializer';
export {
  canExecuteWorkspaceCommand,
  dispatchWorkspaceCommand,
  WORKSPACE_COMMANDS,
  type WorkspaceCommandContext,
  type WorkspaceCommandHandlers,
  type WorkspaceCommandId,
  type WorkspaceCommandSpec,
} from './common/commands';
