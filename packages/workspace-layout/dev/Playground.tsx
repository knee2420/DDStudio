import { CommandPalette } from 'design-kit/core/composite/command-palette';
import { Tree } from 'design-kit/core/composite/tree';
import { Badge } from 'design-kit/core/display/badge';
import { Kbd } from 'design-kit/core/display/kbd';
import { Button } from 'design-kit/core/inputs/button';
import { Toast } from 'design-kit/core/overlays/toast';
import { Bot, FolderTree, ListTree } from 'lucide-react';
import { useRef, useState } from 'react';
import { LAYOUT_PRESETS, WORKSPACE_COMMANDS, type WorkspacePresetId } from '../src/index';
import { WorkspaceShell, type WorkspaceShellHandle } from '../src/react';
import { SAMPLE_COMPONENTS, SAMPLE_REGISTRY, SAMPLE_TREE_NODES } from './sampleWorkspace';

export function Playground({ logAction }: { logAction: (msg: string) => void }) {
  const shellRef = useRef<WorkspaceShellHandle | null>(null);
  const [snapshotJson, setSnapshotJson] = useState<string>('');
  const [savedJson, setSavedJson] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [tabSeq, setTabSeq] = useState(3);
  const toast = Toast.useToastManager();

  const handleReady = (handle: WorkspaceShellHandle) => {
    handle.openPanel({
      panelId: 'doc:architecture.md',
      panelType: 'document',
      title: 'architecture.md',
      resourceId: 'architecture.md',
      params: { summary: '2-kernel 아키텍처 핵심 규약 문서입니다.' },
    });
    handle.openPanel({
      panelId: 'doc:api-guide.md',
      panelType: 'document',
      title: 'api-guide.md',
      resourceId: 'api-guide.md',
      params: { dirty: true, summary: '미저장 변경 상태(dirty)가 탭에 표시됩니다.' },
    });
    handle.openPanel({
      panelId: 'outline:main',
      panelType: 'outlinePanel',
      title: '문서 목차',
      direction: 'right',
    });
    logAction('Playground ready: 초기 패널 3개 배치 완료');
  };

  const openSampleDoc = (resourceId: string) => {
    if (SAMPLE_TREE_NODES[resourceId]?.children?.length) return;
    shellRef.current?.openPanel({
      panelType: 'document',
      title: resourceId,
      resourceId,
      params: { resourceId },
    });
    logAction(`Explorer open: ${resourceId}`);
  };

  const saveSnapshot = () => {
    const snap = shellRef.current?.exportSnapshot();
    if (!snap) return;
    const raw = JSON.stringify(snap, null, 2);
    setSavedJson(raw);
    toast.add({ title: '레이아웃 저장됨', description: '현재 Dockview · 사이드바 상태를 스냅샷으로 보관했습니다.', type: 'success' });
    logAction('Snapshot saved');
  };

  const restoreSnapshot = () => {
    if (!savedJson || !shellRef.current) return;
    const res = shellRef.current.importSnapshot(savedJson);
    toast.add({
      title: '레이아웃 복원됨',
      description: res.recovered ? `복구됨 (제외 패널: ${res.droppedPanels.join(', ')})` : '저장된 배치를 그대로 복원했습니다.',
      type: 'info',
    });
    logAction(`Snapshot restored (recovered=${res.recovered})`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div className="wl-playground-controls">
        {(Object.keys(LAYOUT_PRESETS) as WorkspacePresetId[]).map((presetId) => (
          <Button
            key={presetId}
            size="xs"
            variant="outline"
            onClick={() => {
              shellRef.current?.applyPreset(presetId);
              logAction(`Preset: ${presetId}`);
            }}
          >
            {LAYOUT_PRESETS[presetId].label}
          </Button>
        ))}

        <Button
          size="xs"
          variant="primary"
          onClick={() => {
            const n = tabSeq;
            setTabSeq((s) => s + 1);
            shellRef.current?.openPanel({
              panelType: 'document',
              title: `untitled-${n}.md`,
              resourceId: `untitled-${n}.md`,
            });
            logAction(`New tab: untitled-${n}.md`);
          }}
        >
          + 새 탭
        </Button>

        <Button size="xs" variant="subtle" onClick={() => shellRef.current?.executeCommand('splitRight')}>
          오른쪽 분할
        </Button>
        <Button size="xs" variant="subtle" onClick={() => shellRef.current?.executeCommand('floatActiveGroup')}>
          플로팅 창
        </Button>
        <Button size="xs" variant="subtle" onClick={() => shellRef.current?.executeCommand('reopenClosedTab')}>
          닫은 탭 복원
        </Button>
        <Button size="xs" variant="outline" onClick={saveSnapshot}>
          스냅샷 저장
        </Button>
        <Button size="xs" variant="outline" disabled={!savedJson} onClick={restoreSnapshot}>
          복원
        </Button>
        <Button size="xs" variant="outline" onClick={() => setPaletteOpen(true)}>
          명령 팔레트 <Kbd>Ctrl+K</Kbd>
        </Button>
      </div>

      <div className="wl-playground-stage">
        <WorkspaceShell
          ref={shellRef}
          registry={SAMPLE_REGISTRY}
          components={SAMPLE_COMPONENTS}
          onReady={handleReady}
          onCommandPaletteOpen={() => setPaletteOpen(true)}
          onNewPanel={() => {
            const n = tabSeq;
            setTabSeq((s) => s + 1);
            shellRef.current?.openPanel({
              panelType: 'document',
              title: `untitled-${n}.md`,
              resourceId: `untitled-${n}.md`,
            });
          }}
          onSnapshotChange={(_snap, json) => setSnapshotJson(json)}
          onCommand={(id) => logAction(`Command executed: ${id}`)}
          activityItems={[
            { id: 'explorer', label: '파일 탐색기', icon: <FolderTree size={16} /> },
            { id: 'outline', label: '문서 아웃라인', icon: <ListTree size={16} /> },
            { id: 'agent', label: '에이전트 뷰', icon: <Bot size={16} /> },
          ]}
          leftSidebarContent={(view) => {
            if (view === 'outline') {
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '4px' }}>
                  <Badge variant="outline">문서 목차 뷰</Badge>
                  <Button size="xs" variant="ghost" onClick={() => shellRef.current?.openPanel({ panelType: 'outlinePanel' })}>
                    중앙에 목차 패널 열기
                  </Button>
                </div>
              );
            }
            if (view === 'agent') {
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '4px' }}>
                  <Badge variant="accent">에이전트 어댑터</Badge>
                  <Button size="xs" variant="primary" onClick={() => shellRef.current?.openPanel({ panelType: 'agentPanel', direction: 'right' })}>
                    에이전트 패널 도킹
                  </Button>
                </div>
              );
            }
            return (
              <Tree
                rootId="root"
                nodes={SAMPLE_TREE_NODES}
                initialExpandedItems={['docs', 'specs']}
                onSelect={(ids) => {
                  if (ids[0]) openSampleDoc(ids[0]);
                }}
              />
            );
          }}
          rightSidebarTitle="에이전트 · 인스펙터"
          rightSidebarContent={
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <Badge variant="accent">에이전트 협업 슬롯</Badge>
              <p style={{ margin: 0, fontSize: 'var(--dd-ui-size-sm)', color: 'var(--dd-text-secondary)' }}>
                이 영역은 agent-ui 또는 문서 인스펙터를 도킹하는 우측 사이드바 슬롯입니다.
              </p>
            </div>
          }
          bottomPanelTitle="실시간 Layout JSON (api.toJSON())"
          bottomPanelContent={<pre className="wl-pre">{snapshotJson || '{}'}</pre>}
        />
      </div>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        enableGlobalShortcut
        items={WORKSPACE_COMMANDS.map((cmd) => ({
          id: cmd.id,
          label: cmd.title,
          shortcut: cmd.shortcut,
          onSelect: () => {
            shellRef.current?.executeCommand(cmd.id);
          },
        }))}
      />
    </div>
  );
}
