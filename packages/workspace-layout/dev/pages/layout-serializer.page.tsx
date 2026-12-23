import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import {
  DEFAULT_SIDEBAR_STATE,
  LAYOUT_PRESETS,
  safeParseWorkspaceSnapshot,
  serializeWorkspaceSnapshot,
  WORKSPACE_LAYOUT_SCHEMA_VERSION,
} from '../../src/index';
import type { WorkspacePageMeta } from '../page';
import { SAMPLE_REGISTRY } from '../sampleWorkspace';

function SerializerDemo({ log }: { log: (msg: string) => void }) {
  const [output, setOutput] = useState(() =>
    serializeWorkspaceSnapshot({
      schemaVersion: WORKSPACE_LAYOUT_SCHEMA_VERSION,
      sidebar: DEFAULT_SIDEBAR_STATE,
    }),
  );
  const [status, setStatus] = useState<string>('유효한 기본 스냅샷');

  const testCorrupt = () => {
    const res = safeParseWorkspaceSnapshot('{ broken json', SAMPLE_REGISTRY);
    setOutput(serializeWorkspaceSnapshot(res.snapshot));
    setStatus(`손상 JSON 복구됨 (recovered=${res.recovered})`);
    log('Corrupt JSON recovered safely');
  };

  const testUnknownPanel = () => {
    const sample = serializeWorkspaceSnapshot({
      schemaVersion: 1,
      sidebar: DEFAULT_SIDEBAR_STATE,
      dockview: {
        grid: { root: {}, width: 800, height: 600, orientation: 'HORIZONTAL' },
        panels: {
          p1: { id: 'p1', contentComponent: 'document', title: '유효 패널' },
          p2: { id: 'p2', contentComponent: 'removedPluginPanel', title: '삭제된 패널' },
        },
      },
    });
    const res = safeParseWorkspaceSnapshot(sample, SAMPLE_REGISTRY);
    setOutput(serializeWorkspaceSnapshot(res.snapshot));
    setStatus(`미등록 패널 제거됨: ${res.droppedPanels.join(', ')}`);
    log(`Dropped unknown panels: ${res.droppedPanels.join(', ')}`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
        <Button size="xs" variant="outline" onClick={testCorrupt}>손상 JSON 복구 테스트</Button>
        <Button size="xs" variant="outline" onClick={testUnknownPanel}>미등록 패널 필터링 테스트</Button>
        <Badge variant="info">{status}</Badge>
      </div>
      <pre className="wl-pre">{output}</pre>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        {Object.values(LAYOUT_PRESETS).map((preset) => (
          <Badge key={preset.id} variant="outline">
            {preset.id}: {preset.label}
          </Badge>
        ))}
      </div>
    </div>
  );
}

const page: WorkspacePageMeta = {
  group: 'common',
  order: 2,
  title: 'LayoutSerializer & Presets',
  layer: 'common',
  exportPath: "import { safeParseWorkspaceSnapshot, serializeWorkspaceSnapshot, LAYOUT_PRESETS } from 'workspace-layout';",
  description: 'Dockview JSON(api.toJSON)과 사이드바 상태를 하나의 스키마 버전으로 직렬화하고, 복원 시 미등록 패널이나 손상 데이터를 안전하게 폴백 처리합니다.',
  render: (log) => <SerializerDemo log={log} />,
};

export default page;
