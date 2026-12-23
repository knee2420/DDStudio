import { useRef } from 'react';
import { WorkspaceShell, type WorkspaceShellHandle } from '../../src/react';
import type { WorkspacePageMeta } from '../page';
import { SAMPLE_COMPONENTS, SAMPLE_REGISTRY } from '../sampleWorkspace';

function MiniShell({ log }: { log: (msg: string) => void }) {
  const ref = useRef<WorkspaceShellHandle | null>(null);
  return (
    <div style={{ height: '340px', width: '100%' }}>
      <WorkspaceShell
        ref={ref}
        registry={SAMPLE_REGISTRY}
        components={SAMPLE_COMPONENTS}
        initialSidebar={{ leftOpen: false }}
        enableKeybindings={false}
        onReady={(handle) => {
          handle.openPanel({ panelType: 'document', title: 'panel-a.md', resourceId: 'panel-a.md' });
          handle.openPanel({ panelType: 'document', title: 'panel-b.md', resourceId: 'panel-b.md', direction: 'right' });
          log('WorkspaceShell standalone mounted');
        }}
      />
    </div>
  );
}

const page: WorkspacePageMeta = {
  group: 'browser',
  order: 1,
  title: 'WorkspaceShell',
  layer: 'browser',
  exportPath: "import { WorkspaceShell, type WorkspaceShellHandle } from 'workspace-layout/react';",
  docsUrl: 'https://dockview.dev/docs/overview/getStarted',
  description: 'ActivityBar + 좌/우 접이식 사이드바 + DockviewReact + 하단 패널 + tinykeys 단축키를 통합 조립하는 최상위 워크스페이스 셸입니다.',
  spec: [
    { name: 'registry', type: 'PanelRegistry', description: '패널 타입 및 싱글톤/최소크기 계약' },
    { name: 'components', type: 'Record<string, React.FC<IDockviewPanelProps>>', description: 'panelType별 React 패널 컴포넌트 맵' },
    { name: 'services', type: 'WorkspaceServices', description: '닫기 확인, 레이아웃 변경, Popout URL 등 앱 포트' },
    { name: 'enableKeybindings', type: 'boolean', defaultValue: 'true', description: 'tinykeys 전역 단축키 활성화 여부' },
  ],
  render: (log) => <MiniShell log={log} />,
};

export default page;
