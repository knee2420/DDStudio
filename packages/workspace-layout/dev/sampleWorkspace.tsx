import type { TreeNodeData } from 'design-kit/core/composite/tree';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import type { IDockviewPanelProps } from 'dockview-react';
import { createPanelRegistry } from '../src/index';

export const SAMPLE_REGISTRY = createPanelRegistry([
  {
    panelType: 'document',
    title: '문서 편집기',
    iconKey: 'file',
    minWidth: 220,
    minHeight: 160,
    allowPopout: true,
  },
  {
    panelType: 'outlinePanel',
    title: '문서 목차',
    iconKey: 'outline',
    singleton: true,
    minWidth: 200,
    allowPopout: true,
  },
  {
    panelType: 'agentPanel',
    title: '에이전트 어시스턴트',
    iconKey: 'agent',
    singleton: true,
    minWidth: 240,
    allowPopout: true,
  },
  {
    panelType: 'inspectorPanel',
    title: '레이아웃 인스펙터',
    iconKey: 'inspect',
    minWidth: 200,
    allowPopout: true,
  },
]);

export const SAMPLE_TREE_NODES: Record<string, TreeNodeData> = {
  root: { id: 'root', label: 'DDStudio Workspace', children: ['docs', 'specs', 'notes'] },
  docs: { id: 'docs', label: 'docs', children: ['architecture.md', 'api-guide.md'] },
  'architecture.md': { id: 'architecture.md', label: 'architecture.md' },
  'api-guide.md': { id: 'api-guide.md', label: 'api-guide.md' },
  specs: { id: 'specs', label: 'specs', children: ['layout-schema.json', 'shortcuts.md'] },
  'layout-schema.json': { id: 'layout-schema.json', label: 'layout-schema.json' },
  'shortcuts.md': { id: 'shortcuts.md', label: 'shortcuts.md' },
  notes: { id: 'notes', label: 'release-notes.md' },
};

export function DocumentPanel(props: IDockviewPanelProps<{ resourceId?: string; summary?: string; dirty?: boolean }>) {
  const dirty = Boolean(props.params?.dirty);
  return (
    <div className="wl-panel-body">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <strong>{props.api.title}</strong>
          {dirty ? <Badge variant="warning">미저장</Badge> : <Badge variant="success">동기화됨</Badge>}
        </div>
        <Button
          size="xs"
          variant="outline"
          onClick={() => props.api.updateParameters({ dirty: !dirty })}
        >
          {dirty ? '저장 완료 표시' : '수정(Dirty) 토글'}
        </Button>
      </div>
      <p style={{ margin: '0 0 8px', color: 'var(--dd-text-secondary)' }}>
        리소스 ID: <code>{props.params?.resourceId ?? props.api.id}</code>
      </p>
      <p style={{ margin: 0, color: 'var(--dd-muted)' }}>
        {props.params?.summary ??
          '탭을 드래그해 상하좌우로 분할하거나, 그룹 헤더에서 플로팅/팝아웃 분리 및 우클릭 컨텍스트 메뉴를 테스트해 보세요.'}
      </p>
    </div>
  );
}

export function OutlineMockPanel() {
  return (
    <div className="wl-panel-body">
      <strong>문서 목차 (Singleton)</strong>
      <ul style={{ margin: '10px 0 0', paddingLeft: '18px', color: 'var(--dd-text-secondary)' }}>
        <li>1. 패키지 경계 규칙</li>
        <li>2. PanelRegistry & Services</li>
        <li>3. DockviewThemeBridge</li>
        <li>4. JSON 직렬화 & 복원</li>
      </ul>
    </div>
  );
}

export function AgentMockPanel() {
  return (
    <div className="wl-panel-body">
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
        <strong>에이전트 실행 패널 (Singleton)</strong>
        <Badge variant="accent">대기 중</Badge>
      </div>
      <p style={{ margin: 0, color: 'var(--dd-text-secondary)' }}>
        도메인 중립 에이전트 어댑터 영역입니다. 중앙 편집 그룹 옆에 도킹하거나 별도 창(Popout)으로 떼어 배치할 수 있습니다.
      </p>
    </div>
  );
}

export function InspectorMockPanel(props: IDockviewPanelProps<{ note?: string }>) {
  return (
    <div className="wl-panel-body">
      <strong>패널 인스펙터</strong>
      <p style={{ margin: '8px 0 0', color: 'var(--dd-muted)' }}>
        패널 ID: <code>{props.api.id}</code>
      </p>
    </div>
  );
}

export const SAMPLE_COMPONENTS = {
  document: DocumentPanel,
  outlinePanel: OutlineMockPanel,
  agentPanel: AgentMockPanel,
  inspectorPanel: InspectorMockPanel,
};
