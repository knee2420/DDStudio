import { Badge } from 'design-kit/core/display/badge';
import { Kbd } from 'design-kit/core/display/kbd';
import { Button } from 'design-kit/core/inputs/button';
import { AlertDialog } from 'design-kit/core/overlays/alert-dialog';
import { Toast } from 'design-kit/core/overlays/toast';
import { createMemoryProvider } from 'filesystem';
import { Bot, FolderTree, ListTree, Search } from 'lucide-react';
import { createListProvider, type TreeStore } from 'navigator';
import { createFileOpenProvider, createFileSearchProvider, createFileTreeProvider, moveIds } from 'navigator/files';
import { Palette, SearchView, TreeView } from 'navigator/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { canExecuteWorkspaceCommand, LAYOUT_PRESETS, WORKSPACE_COMMANDS, type WorkspacePresetId, type WorkspaceServices } from '../src/index';
import { WorkspaceShell, type WorkspaceShellHandle } from '../src/react';
import { SAMPLE_COMPONENTS, SAMPLE_REGISTRY, SAMPLE_FILES } from './sampleWorkspace';

const LAYOUT_KEY = 'workspace-layout.demo.layout';
const VIEW_KEY = 'workspace-layout.demo.view';

interface SavedView {
  expanded: readonly string[];
  recent: readonly string[];
}

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

function readView(): SavedView {
  const fallback: SavedView = { expanded: ['docs', 'specs'], recent: [] };
  try {
    return { ...fallback, ...(JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}') as Partial<SavedView>) };
  } catch {
    return fallback;
  }
}

export function Playground({ logAction }: { logAction: (msg: string) => void }) {
  const shellRef = useRef<WorkspaceShellHandle | null>(null);
  const [snapshotJson, setSnapshotJson] = useState<string>('');
  const [savedJson, setSavedJson] = useState<string | null>(null);
  const [palette, setPalette] = useState<string | null>(null);
  const [run, setRun] = useState(1);
  const [view, setView] = useState(readView);
  const [closing, setClosing] = useState<{ title: string; answer: (ok: boolean) => void }[]>([]);
  const [files] = useState(() => createMemoryProvider({ initialFiles: SAMPLE_FILES }));
  const tree = useRef<TreeStore>(null);
  const [tabSeq, setTabSeq] = useState(3);
  const toast = Toast.useToastManager();

  useEffect(() => localStorage.setItem(VIEW_KEY, JSON.stringify(view)), [view]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      const prefix = { KeyP: '', KeyK: '>' }[event.code];
      if (prefix === undefined) return;
      event.preventDefault();
      setPalette(prefix);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // 셸이 처음 받은 services를 계속 쓰므로 화면을 다시 그려도 같은 것을 준다
  const services = useMemo<WorkspaceServices>(
    () => ({
      onBeforeClose: (_panelId, tab) =>
        !tab?.dirty ||
        new Promise((resolve) => {
          const answer = (ok: boolean) => {
            setClosing((all) => all.filter((entry) => entry.answer !== answer));
            resolve(ok);
          };
          setClosing((all) => [...all, { title: tab.title, answer }]);
        }),
      onActivePanelChange: (panelId) => {
        const resourceId = panelId && shellRef.current?.dockviewApi?.getPanel(panelId)?.params?.resourceId;
        if (typeof resourceId === 'string') void tree.current?.reveal(resourceId);
      },
    }),
    [],
  );

  const nav = useMemo(() => {
    const openFile = async (path: string, line?: number) => {
      const { content } = await files.readFile(path);
      shellRef.current?.openPanel({
        panelType: 'document',
        title: nameOf(path),
        resourceId: path,
        params: { summary: line ? content.split('\n')[line - 1] : content },
      });
      setView((prev) => ({ ...prev, recent: [path, ...prev.recent.filter((id) => id !== path)].slice(0, 5) }));
    };
    const port = {
      listDir: files.listDir.bind(files),
      readFile: files.readFile.bind(files),
      watch: files.watch.bind(files),
      async rename(from: string, to: string) {
        await files.rename(from, to);
        const map = moveIds([{ from, to }]);
        for (const panel of shellRef.current?.dockviewApi?.panels ?? []) {
          const resourceId: unknown = panel.params?.resourceId;
          if (typeof resourceId !== 'string' || map(resourceId) === resourceId) continue;
          panel.api.updateParameters({ resourceId: map(resourceId) });
          panel.api.setTitle(nameOf(map(resourceId)));
        }
        setView((prev) => ({ ...prev, recent: prev.recent.map(map) }));
      },
    };
    return {
      openFile,
      tree: createFileTreeProvider(port),
      search: createFileSearchProvider(port),
      palette: [
        createFileOpenProvider(port, { placeholder: '문서 이름 (명령은 >)', open: openFile }),
        createListProvider({
          prefix: '>',
          placeholder: '명령',
          items: () => {
            const context = shellRef.current?.getCommandContext();
            return WORKSPACE_COMMANDS.map((command) => ({
              id: command.id,
              label: command.title,
              shortcut: command.shortcut,
              keywords: [command.description],
              disabled: !context || !canExecuteWorkspaceCommand(command.id, context),
            }));
          },
          run: (item) => void shellRef.current?.executeCommand(item.id),
        }),
      ],
    };
  }, [files]);

  const restart = () => {
    setView(readView());
    setRun((n) => n + 1);
    logAction('App restarted');
  };

  const handleReady = (handle: WorkspaceShellHandle) => {
    const saved = localStorage.getItem(LAYOUT_KEY);
    if (saved) {
      const { recovered } = handle.importSnapshot(saved);
      logAction(`Layout restored (recovered=${recovered})`);
      return;
    }
    handle.openPanel({
      panelId: 'doc:architecture',
      panelType: 'document',
      title: 'architecture.md',
      resourceId: 'docs/architecture.md',
      params: { summary: '2-kernel 아키텍처 핵심 규약 문서입니다.' },
    });
    handle.openPanel({
      panelId: 'doc:api-guide',
      panelType: 'document',
      title: 'api-guide.md',
      resourceId: 'docs/api-guide.md',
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
        <Button size="xs" variant="outline" onClick={() => setPalette('>')}>
          명령 팔레트 <Kbd>Ctrl+K</Kbd>
        </Button>
        <Button size="xs" variant="outline" onClick={() => setPalette('')}>
          문서 찾기 <Kbd>Ctrl+P</Kbd>
        </Button>
        <Button size="xs" variant="outline" onClick={restart}>
          앱 다시 켜기
        </Button>
        <Button
          size="xs"
          variant="outline"
          onClick={() => {
            localStorage.removeItem(LAYOUT_KEY);
            localStorage.removeItem(VIEW_KEY);
            restart();
          }}
        >
          처음 상태로
        </Button>
      </div>

      <div className="wl-playground-stage">
        <WorkspaceShell
          key={run}
          ref={shellRef}
          services={services}
          registry={SAMPLE_REGISTRY}
          components={SAMPLE_COMPONENTS}
          onReady={handleReady}
          onCommandPaletteOpen={() => setPalette('>')}
          onNewPanel={() => {
            const n = tabSeq;
            setTabSeq((s) => s + 1);
            shellRef.current?.openPanel({
              panelType: 'document',
              title: `untitled-${n}.md`,
              resourceId: `untitled-${n}.md`,
            });
          }}
          onSnapshotChange={(_snap, json) => {
            setSnapshotJson(json);
            localStorage.setItem(LAYOUT_KEY, json);
          }}
          onCommand={(id) => logAction(`Command executed: ${id}`)}
          activityItems={[
            { id: 'explorer', label: '파일 탐색기', icon: <FolderTree size={16} /> },
            { id: 'search', label: '검색', icon: <Search size={16} /> },
            { id: 'outline', label: '문서 아웃라인', icon: <ListTree size={16} /> },
            { id: 'agent', label: '에이전트 뷰', icon: <Bot size={16} /> },
          ]}
          leftSidebarContent={(activeView) => {
            if (activeView === 'search') {
              return <SearchView provider={nav.search} onOpen={(group, match) => void nav.openFile(group.id, match.line)} />;
            }
            if (activeView === 'outline') {
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '4px' }}>
                  <Badge variant="outline">문서 목차 뷰</Badge>
                  <Button size="xs" variant="ghost" onClick={() => shellRef.current?.openPanel({ panelType: 'outlinePanel' })}>
                    중앙에 목차 패널 열기
                  </Button>
                </div>
              );
            }
            if (activeView === 'agent') {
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
              <TreeView
                ref={tree}
                provider={nav.tree}
                label="파일 탐색기"
                initialExpanded={view.expanded}
                onExpandedChange={(expanded) => setView((prev) => ({ ...prev, expanded }))}
                onOpen={(item) => {
                  void nav.openFile(item.id);
                  logAction(`Explorer open: ${item.id}`);
                }}
                menu={(items) =>
                  items.length === 1 ? [{ id: 'rename', label: '이름 바꾸기', shortcut: 'F2', onSelect: () => tree.current?.startRename(items[0]!.id) }] : []
                }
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

      <Palette
        open={palette !== null}
        initialQuery={palette ?? ''}
        onOpenChange={(open) => !open && setPalette(null)}
        providers={nav.palette}
        recentIds={view.recent}
        onRunError={(error) => logAction(`Failed: ${(error as Error).message}`)}
      />

      <AlertDialog open={closing.length > 0}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop />
          <AlertDialog.Viewport>
            <AlertDialog.Popup>
              <AlertDialog.Title>저장하지 않은 변경이 있습니다</AlertDialog.Title>
              <AlertDialog.Description>{closing[0]?.title}을(를) 저장하지 않고 닫을까요?</AlertDialog.Description>
              <AlertDialog.Footer>
                <Button size="sm" onClick={() => closing[0]?.answer(false)}>계속 편집</Button>
                <Button size="sm" variant="danger" onClick={() => closing[0]?.answer(true)}>저장하지 않고 닫기</Button>
              </AlertDialog.Footer>
            </AlertDialog.Popup>
          </AlertDialog.Viewport>
        </AlertDialog.Portal>
      </AlertDialog>
    </div>
  );
}
