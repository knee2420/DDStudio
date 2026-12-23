import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { createPanelRegistry, type PanelDefinition } from '../../src/index';
import type { WorkspacePageMeta } from '../page';
import { SAMPLE_REGISTRY } from '../sampleWorkspace';

function RegistryDemo({ log }: { log: (msg: string) => void }) {
  const [registry] = useState(() => createPanelRegistry(SAMPLE_REGISTRY.list()));
  const [items, setItems] = useState<PanelDefinition[]>(() => registry.list());

  const addCustom = () => {
    const id = `custom-${items.length + 1}`;
    registry.register({
      panelType: id,
      title: `확장 패널 ${items.length + 1}`,
      iconKey: 'inspect',
      singleton: false,
      allowPopout: true,
    });
    setItems(registry.list());
    log(`Registered panelType: ${id}`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <Button size="sm" variant="primary" onClick={addCustom}>
          테스트 패널 타입 동적 등록
        </Button>
        <Badge variant="accent">등록 수: {items.length}</Badge>
      </div>
      <table className="wl-spec-table">
        <thead>
          <tr>
            <th>panelType</th>
            <th>제목</th>
            <th>singleton</th>
            <th>Popout</th>
          </tr>
        </thead>
        <tbody>
          {items.map((def) => (
            <tr key={def.panelType}>
              <td><code>{def.panelType}</code></td>
              <td>{def.title}</td>
              <td><Badge variant={def.singleton ? 'info' : 'outline'}>{def.singleton ? '단일' : '다중'}</Badge></td>
              <td>{def.allowPopout ? '허용' : '비허용'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const page: WorkspacePageMeta = {
  group: 'common',
  order: 1,
  title: 'PanelRegistry & Services',
  layer: 'common',
  exportPath: "import { createPanelRegistry, type WorkspaceServices } from 'workspace-layout';",
  description: '패키지가 패널 내용을 직접 import하지 않고, 호스트 앱이 패널 타입 계약과 콜백 포트를 등록·주입하는 DOM 비의존 코어입니다.',
  spec: [
    { name: 'panelType', type: 'string', description: 'Dockview 컴포넌트 매핑 키' },
    { name: 'singleton', type: 'boolean', defaultValue: 'false', description: 'true면 중복 생성 대신 기존 패널 포커스' },
    { name: 'allowPopout', type: 'boolean', defaultValue: 'false', description: '별도 창 분리 허용 여부' },
    { name: 'WorkspaceServices', type: 'interface', description: 'onBeforeClose, onLayoutChange, onActivePanelChange 등 앱 포트' },
  ],
  render: (log) => <RegistryDemo log={log} />,
};

export default page;
