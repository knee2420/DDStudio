import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { ClosedTabsHistory, type ClosedTabEntry } from '../../src/index';
import type { WorkspacePageMeta } from '../page';

function TabModelDemo({ log }: { log: (msg: string) => void }) {
  const [history] = useState(() => new ClosedTabsHistory(10));
  const [list, setList] = useState<readonly ClosedTabEntry[]>([]);
  const [count, setCount] = useState(1);

  const pushClosed = () => {
    const n = count;
    setCount((c) => c + 1);
    history.push({
      panelId: `doc:note-${n}`,
      panelType: 'document',
      title: `note-${n}.md`,
      resourceId: `note-${n}.md`,
      closedAt: Date.now(),
    });
    setList(history.list());
    log(`Closed tab recorded: note-${n}.md`);
  };

  const popRestore = () => {
    const restored = history.pop();
    setList(history.list());
    log(restored ? `Restored: ${restored.title}` : 'History empty');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <Button size="sm" variant="outline" onClick={pushClosed}>탭 닫기 기록</Button>
        <Button size="sm" variant="primary" disabled={list.length === 0} onClick={popRestore}>최근 탭 복원 (Ctrl+Shift+T)</Button>
        <Badge variant="accent">스택: {list.length}</Badge>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {list.length === 0 ? (
          <span style={{ color: 'var(--dd-muted)' }}>최근 닫은 탭 기록이 없습니다.</span>
        ) : (
          list.map((entry) => (
            <Badge key={`${entry.panelId}-${entry.closedAt}`} variant="outline">
              {entry.title}
            </Badge>
          ))
        )}
      </div>
    </div>
  );
}

const page: WorkspacePageMeta = {
  group: 'common',
  order: 3,
  title: 'ClosedTabsHistory & CustomTab',
  layer: 'common',
  exportPath: "import { ClosedTabsHistory, findTabByResource } from 'workspace-layout'; import { createCustomTab } from 'workspace-layout/react';",
  description: '닫힌 탭 복원 스택(ClosedTabsHistory), 리소스 중복 포커스(findTabByResource), 그리고 Pin·Dirty·Preview·ContextMenu를 지원하는 CustomTab입니다.',
  spec: [
    { name: 'dirty', type: 'boolean', defaultValue: 'false', description: '미저장 원형 인디케이터(--dd-warning) 표시' },
    { name: 'pinned', type: 'boolean', defaultValue: 'false', description: '고정 핀 아이콘 표시 및 닫기 버튼 숨김' },
    { name: 'preview', type: 'boolean', defaultValue: 'false', description: '미리보기 탭 이탤릭 표시' },
  ],
  render: (log) => <TabModelDemo log={log} />,
};

export default page;
