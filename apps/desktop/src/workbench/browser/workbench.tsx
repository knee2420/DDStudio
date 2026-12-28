import './workbench.css';
import { Button } from 'design-kit/core/inputs/button';
import { StrictMode, useEffect, useMemo, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { WorkspaceShell, type ActivityBarItem, type TabAccent } from 'workspace-layout/react';
import { useObservable } from '../../base/browser/useObservable';
import { ICommandService } from '../../platform/commands/common/commands';
import { ServiceProvider, useService, useServices } from '../../platform/instantiation/browser/serviceContext';
import type { IInstantiationService } from '../../platform/instantiation/common/instantiation';
import { product } from '../../platform/product/common/product';
import { ISettingsService } from '../../platform/settings/common/settings';
import { getPanels, getViews, type PanelDescriptor } from '../common/views';
import { ITabDecorationsService } from '../services/tabDecorations/common/tabDecorations';
import { IWorkspaceService, ManageWorkspaces, OpenWorkspace } from '../services/workspace/common/workspace';
import { ThemeSetting } from './actions/layoutActions';
import { Icon } from './icons';
import { ILayoutService } from './layout';
import { getOverlays } from './overlays';
import { ConfirmDialog } from './parts/dialogs/confirmDialog';
import { Notifications } from './parts/notifications/toast';
import { RightSidebar } from './parts/sidebar/rightSidebar';
import { useViewCount } from './parts/sidebar/viewCount';
import { WorkspaceProfile } from './parts/sidebar/workspaceProfile';
import { Ribbon } from './parts/titlebar/ribbon';
import { TopMenuBar } from './parts/titlebar/topMenuBar';
import { ShowCommands } from './showCommands';

type DockPanels = ComponentProps<typeof WorkspaceShell>['components'];

function toDockPanel({ component: Panel }: PanelDescriptor): DockPanels[string] {
  return function DockPanel({ api, params }) {
    return <Panel tabId={api.id} params={params as Record<string, unknown>} />;
  };
}

const NONE = { get: () => 0, onDidChange: () => ({ dispose() {} }) };
const noCount = () => NONE;

/** 세로 줄의 화면 아이콘. 개수는 화면마다 따로 센다 */
function useActivityItems(): ActivityBarItem[] {
  // 화면의 수는 앱이 켜진 뒤에 바뀌지 않으므로 훅의 차례도 그대로다
  return getViews('left').map((view) => ({ id: view.id, label: view.title, icon: <Icon name={view.icon} />, count: useViewCount(view.count ?? noCount) }));
}

function useTheme(): void {
  const theme = useObservable(useService(ISettingsService).observe(ThemeSetting));
  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => (document.documentElement.dataset['theme'] = theme === 'system' ? (query.matches ? 'dark' : 'light') : theme);
    apply();
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, [theme]);
}

function Shell() {
  const layout = useService(ILayoutService);
  const commands = useService(ICommandService);
  const tabDecorations = useObservable(useService(ITabDecorationsService).decorations);
  const services = useServices();
  const components = useMemo(() => Object.fromEntries(getPanels().map((panel) => [panel.type, toDockPanel(panel)])), []);
  const tabAccents = useMemo(() => {
    const map = new Map<string, TabAccent>();
    for (const [key, { agent, label }] of tabDecorations) {
      if (agent !== undefined) map.set(key, { tone: 'agent', pulse: agent === 'active', label });
    }
    return map;
  }, [tabDecorations]);
  const shellServices = useMemo(
    () => ({
      onBeforeClose: layout.mayClose.bind(layout),
      onActivePanelChange: () => layout.layoutChanged(),
      onLayoutChange: () => layout.layoutChanged(),
    }),
    [layout],
  );
  useEffect(() => void services.get(IWorkspaceService).restore(), [services]);
  return (
    <WorkspaceShell
      className="app-shell"
      registry={layout.registry}
      components={components}
      services={shellServices}
      enableKeybindings={false}
      activityHeader={<TopMenuBar />}
      activityItems={useActivityItems()}
      activityFooter={<Ribbon />}
      leftSidebarFooter={<WorkspaceProfile />}
      leftSidebarContent={(id) => {
        const View = getViews('left').find((view) => view.id === id)?.component;
        return View ? <View /> : null;
      }}
      rightSidebarTitle="작업"
      rightSidebarContent={<RightSidebar />}
      onReady={(handle) => layout.attach(handle)}
      onCommandPaletteOpen={() => commands.run(ShowCommands)}
      tabAccents={tabAccents}
    />
  );
}

/** 작업 폴더가 없을 때 */
function Welcome() {
  const commands = useService(ICommandService);
  const { ready, current, recent } = useObservable(useService(IWorkspaceService).state);
  if (!ready || current) return null;
  return (
    <div className="app-welcome" data-dd-kit>
      <h1>{product.nameLong}</h1>
      <p>글이 들어 있는 폴더를 열면 시작합니다. 파일은 그 폴더에 그대로 있습니다.</p>
      <Button variant="primary" size="lg" onClick={() => commands.run(OpenWorkspace, { id: null })}>폴더 열기</Button>
      <Button variant="ghost" onClick={() => commands.run(ManageWorkspaces)}>새로 만들거나 최근 폴더 보기</Button>
      {recent.length > 0 && (
        <ul aria-label="최근 폴더">
          {recent.map((workspace) => (
            <li key={workspace.id}>
              <Button variant="ghost" onClick={() => commands.run(OpenWorkspace, { id: workspace.id })}>{workspace.name}</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Workbench() {
  useTheme();
  return (
    <Notifications>
      <Shell />
      <Welcome />
      <ConfirmDialog />
      {getOverlays().map(({ id, component: Overlay }) => <Overlay key={id} />)}
    </Notifications>
  );
}

export function renderWorkbench(root: HTMLElement, services: IInstantiationService): void {
  createRoot(root).render(
    <StrictMode>
      <ServiceProvider services={services}>
        <Workbench />
      </ServiceProvider>
    </StrictMode>,
  );
}
