import { describe, expect, it, vi } from 'vitest';
import {
  canExecuteWorkspaceCommand,
  ClosedTabsHistory,
  createPanelRegistry,
  DEFAULT_SIDEBAR_STATE,
  dispatchWorkspaceCommand,
  findTabByResource,
  LAYOUT_PRESETS,
  safeParseWorkspaceSnapshot,
  serializeWorkspaceSnapshot,
  WORKSPACE_COMMANDS,
  WORKSPACE_LAYOUT_SCHEMA_VERSION,
} from '../src/index';

describe('workspace-layout CORE (common)', () => {
  it('PanelRegistry registers, checks, and lists panel definitions', () => {
    const registry = createPanelRegistry([
      { panelType: 'document', title: '문서', singleton: false },
    ]);
    expect(registry.has('document')).toBe(true);
    expect(registry.has('unknown')).toBe(false);
    registry.register({ panelType: 'agent', title: '에이전트', singleton: true });
    expect(registry.list()).toHaveLength(2);
    expect(registry.get('agent')?.singleton).toBe(true);
  });

  it('ClosedTabsHistory tracks recent closed tabs in LIFO order with cap', () => {
    const history = new ClosedTabsHistory(2);
    history.push({ panelId: '1', panelType: 'document', title: 'one.md', closedAt: 1 });
    history.push({ panelId: '2', panelType: 'document', title: 'two.md', closedAt: 2 });
    history.push({ panelId: '3', panelType: 'document', title: 'three.md', closedAt: 3 });

    expect(history.size).toBe(2);
    expect(history.pop()?.title).toBe('three.md');
    expect(history.pop()?.title).toBe('two.md');
    expect(history.pop()).toBeUndefined();
  });

  it('findTabByResource detects already-open resource tab', () => {
    const found = findTabByResource(
      [{ panelId: 'p1', panelType: 'document', title: 'a.md', resourceId: 'docs/a.md' }],
      'docs/a.md',
    );
    expect(found?.panelId).toBe('p1');
  });

  it('safeParseWorkspaceSnapshot recovers corrupted JSON and drops unknown panels', () => {
    const corrupt = safeParseWorkspaceSnapshot('{bad json');
    expect(corrupt.recovered).toBe(true);
    expect(corrupt.snapshot.schemaVersion).toBe(WORKSPACE_LAYOUT_SCHEMA_VERSION);
    expect(corrupt.snapshot.sidebar).toEqual(DEFAULT_SIDEBAR_STATE);

    const registry = createPanelRegistry([{ panelType: 'document', title: 'Doc' }]);
    const raw = serializeWorkspaceSnapshot({
      schemaVersion: WORKSPACE_LAYOUT_SCHEMA_VERSION,
      sidebar: LAYOUT_PRESETS['agent-collab'].sidebar,
      dockview: {
        grid: { root: {}, width: 800, height: 600, orientation: 'HORIZONTAL' },
        panels: {
          keep: { id: 'keep', contentComponent: 'document', title: 'a.md' },
          drop: { id: 'drop', contentComponent: 'missing', title: 'x' },
        },
      },
    });
    const parsed = safeParseWorkspaceSnapshot(raw, registry);
    expect(parsed.recovered).toBe(true);
    expect(parsed.droppedPanels).toEqual(['drop']);
    expect(Object.keys(parsed.snapshot.dockview?.panels ?? {})).toEqual(['keep']);
    expect(parsed.snapshot.sidebar.rightOpen).toBe(true);
  });

  it('WorkspaceCommands enforce preconditions before dispatching', () => {
    expect(WORKSPACE_COMMANDS.length).toBeGreaterThanOrEqual(10);
    const handler = vi.fn();

    const blocked = dispatchWorkspaceCommand(
      'closeActiveTab',
      { hasActiveTab: false, canReopenClosedTab: false, groupCount: 0 },
      { closeActiveTab: handler },
    );
    expect(blocked).toBe(false);
    expect(handler).not.toHaveBeenCalled();

    expect(
      canExecuteWorkspaceCommand('focusNextGroup', { hasActiveTab: true, canReopenClosedTab: false, groupCount: 1 }),
    ).toBe(false);

    const executed = dispatchWorkspaceCommand(
      'closeActiveTab',
      { hasActiveTab: true, canReopenClosedTab: false, groupCount: 1 },
      { closeActiveTab: handler },
    );
    expect(executed).toBe(true);
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
