import { Bot, FolderTree, ListTree } from 'lucide-react';
import { createMemoryProvider } from 'filesystem';
import { createFileTreeProvider } from 'navigator/files';
import { TreeView } from 'navigator/react';
import { useState } from 'react';
import { ActivityBar, SidebarPane } from '../../src/react';
import type { WorkspacePageMeta } from '../page';
import { SAMPLE_FILES } from '../sampleWorkspace';

function SidebarDemo({ log }: { log: (msg: string) => void }) {
  const [open, setOpen] = useState(true);
  const [tree] = useState(() => createFileTreeProvider(createMemoryProvider({ initialFiles: SAMPLE_FILES })));
  const [activeId, setActiveId] = useState('explorer');

  const handleSelect = (id: string) => {
    if (open && activeId === id) {
      setOpen(false);
    } else {
      setActiveId(id);
      setOpen(true);
    }
    log(`Activity select: ${id}`);
  };

  return (
    <div style={{ display: 'flex', height: '260px', border: '1px solid var(--dd-border)', borderRadius: 'var(--dd-radius-md)', overflow: 'hidden' }}>
      <ActivityBar
        activeId={activeId}
        open={open}
        onSelect={handleSelect}
        items={[
          { id: 'explorer', label: '탐색기', icon: <FolderTree size={16} /> },
          { id: 'outline', label: '목차', icon: <ListTree size={16} /> },
          { id: 'agent', label: '에이전트', icon: <Bot size={16} />, count: 3 },
        ]}
      />
      {open && (
        <SidebarPane side="left" title={activeId} width={220} onClose={() => setOpen(false)}>
          {activeId === 'explorer' ? (
            <TreeView provider={tree} initialExpanded={['docs']} onOpen={(item) => log(`Open: ${item.id}`)} />
          ) : (
            <p style={{ margin: 0, color: 'var(--dd-muted)' }}>{activeId} 사이드바 컨텐츠</p>
          )}
        </SidebarPane>
      )}
    </div>
  );
}

const page: WorkspacePageMeta = {
  group: 'browser',
  order: 3,
  title: 'ActivityBar & SidebarPane',
  layer: 'browser',
  exportPath: "import { ActivityBar, SidebarPane } from 'workspace-layout/react';",
  description: '좌측 아이콘 활동 표시줄과 design-kit ScrollArea가 적용된 접이식 좌/우 사이드바 컨테이너입니다.',
  render: (log) => <SidebarDemo log={log} />,
};

export default page;
