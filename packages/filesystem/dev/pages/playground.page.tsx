import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Toast } from 'design-kit/core/overlays/toast';
import type { TreeStore } from 'navigator';
import { createFileOpenProvider, createFileSearchProvider, createFileTreeProvider, moveIds } from 'navigator/files';
import { Palette, SearchView, TreeView } from 'navigator/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type FileSystemEvent, type FileSystemProvider } from '../../src/index';
import type { FsPageMeta } from '../page';
import {
  createBrowserMemorySandbox,
  createHttpSandboxClient,
  detectSandboxBridge,
} from '../sandboxClient';

function SandboxPlayground({ log }: { log: (msg: string) => void }) {
  const [memProvider] = useState(() => createBrowserMemorySandbox());
  const [httpProvider] = useState(() => createHttpSandboxClient());
  const [bridgeAvailable, setBridgeAvailable] = useState(false);
  const [mode, setMode] = useState<'memory' | 'local'>('memory');
  const provider: FileSystemProvider = mode === 'local' && bridgeAvailable ? httpProvider : memProvider;

  const [selectedPath, setSelectedPath] = useState<string>('README.md');
  const [content, setContent] = useState<string>('');
  const [expectedVersion, setExpectedVersion] = useState<string | undefined>(undefined);
  const [newFileName, setNewFileName] = useState<string>('notes/draft.md');
  const [events, setEvents] = useState<FileSystemEvent[]>([]);
  const [conflictBanner, setConflictBanner] = useState<string | null>(null);
  const [sideView, setSideView] = useState<'tree' | 'search'>('tree');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [recentFiles, setRecentFiles] = useState<string[]>([]);
  const tree = useRef<TreeStore>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const toast = Toast.useToastManager();

  const logRef = useRef(log);
  logRef.current = log;

  const openFile = useCallback(
    async (filePath: string) => {
      try {
        const res = await provider.readFile(filePath);
        setSelectedPath(res.path);
        setContent(res.content);
        setExpectedVersion(res.version);
        setConflictBanner(null);
        logRef.current(`Read ${res.path} (v=${res.version.slice(0, 8)})`);
      } catch (err) {
        logRef.current(`Open skipped/failed: ${(err as Error).message}`);
      }
    },
    [provider],
  );

  useEffect(() => {
    void detectSandboxBridge().then((ok) => {
      setBridgeAvailable(ok);
      if (ok) setMode('local');
    });
  }, []);

  useEffect(() => {
    void openFile('README.md');
    const unsub = provider.watch(null, (batch) => {
      setEvents((prev) => [...batch].reverse().concat(prev).slice(0, 25));
    });
    return unsub;
  }, [provider, openFile]);

  const nav = useMemo(() => {
    const files = {
      listDir: provider.listDir.bind(provider),
      readFile: provider.readFile.bind(provider),
      watch: provider.watch.bind(provider),
      // 탐색기에서 이름을 바꾸거나 옮기면 열어 둔 파일의 경로도 따라가야 저장이 옛 자리에 되지 않는다
      async rename(from: string, to: string) {
        await provider.rename(from, to);
        setSelectedPath(moveIds([{ from, to }]));
        logRef.current(`Rename ${from} -> ${to}`);
      },
    };
    return {
      tree: createFileTreeProvider(files),
      search: createFileSearchProvider(files),
      palette: [createFileOpenProvider(files, { placeholder: '파일 이름으로 열기', open: openFile })],
    };
  }, [provider, openFile]);

  const openAtLine = async (path: string, line: number) => {
    await openFile(path);
    setTimeout(() => {
      const area = editor.current;
      if (!area) return;
      const start = area.value.split('\n').slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0);
      area.focus();
      area.setSelectionRange(start, start + (area.value.split('\n')[line - 1]?.length ?? 0));
    }, 0);
  };

  const createFolder = async (parent: string | null) => {
    const siblings = new Set((await provider.listDir(parent ?? '')).map((entry) => entry.name));
    let name = '새 폴더';
    for (let n = 2; siblings.has(name); n += 1) name = `새 폴더 ${n}`;
    const target = parent === null ? name : `${parent}/${name}`;
    await provider.mkdir(target);
    // 만든 것이 알림으로 오기 전에 바로 보이게 하고 이름부터 정하게 한다
    tree.current?.refresh([parent]);
    if (await tree.current?.reveal(target)) tree.current?.startRename(target);
    log(`Folder created: ${target}`);
  };

  const trashAll = async (paths: readonly string[]) => {
    for (const path of paths) {
      try {
        await provider.moveToTrash(path);
        log(`Moved to trash: ${path}`);
      } catch (err) {
        log(`Trash failed: ${(err as Error).message}`);
      }
    }
  };

  const handleSave = async () => {
    try {
      const stat = await provider.writeFile(selectedPath, content, { expectedVersion });
      setExpectedVersion(stat.version);
      setConflictBanner(null);
      toast.add({ title: '원자적 저장 완료', description: `${stat.path} (v=${stat.version?.slice(0, 8)})`, type: 'success' });
      log(`Saved ${stat.path} -> ${stat.version?.slice(0, 8)}`);
    } catch (err) {
      const e = err as Error & { code?: string; currentVersion?: string };
      const msg = `[${e.code ?? 'ERROR'}] ${e.message}`;
      setConflictBanner(msg);
      toast.add({ title: '저장 차단됨', description: msg, type: 'error' });
      log(msg);
    }
  };

  const handleCreate = async () => {
    try {
      await provider.writeFile(newFileName, `# ${newFileName}\n\n새로 생성된 파일입니다.\n`, { createOnly: true });
      await openFile(newFileName);
      await tree.current?.reveal(newFileName);
    } catch (err) {
      log(`Create failed: ${(err as Error).message}`);
    }
  };

  const handleSimulateExternal = async () => {
    await memProvider.simulateExternalWrite(
      selectedPath,
      `${content}\n\n// [외부 에이전트/프로세스가 디스크를 먼저 수정함: ${new Date().toLocaleTimeString()}]`,
    );
    log(`Simulated external write on ${selectedPath} (expectedVersion은 구버전 유지 → 저장 시 CONFLICT)`);
  };

  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
      onKeyDown={(event) => {
        if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'p') return;
        event.preventDefault();
        setPaletteOpen(true);
      }}
    >
      <Palette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        providers={nav.palette}
        recentIds={recentFiles}
        onRun={(item) => {
          setRecentFiles([item.id, ...recentFiles.filter((id) => id !== item.id)].slice(0, 5));
          void tree.current?.reveal(item.id);
        }}
      />
      <div className="fs-row">
        <Badge variant={mode === 'local' ? 'success' : 'accent'}>
          활성 드라이버: {mode === 'local' ? 'LocalLightProvider (.sandbox/)' : 'MemoryProvider'}
        </Badge>
        <Button size="xs" variant="outline" onClick={() => setMode('memory')}>
          Memory 전환
        </Button>
        <Button size="xs" variant="outline" disabled={!bridgeAvailable} onClick={() => setMode('local')}>
          Local Disk(.sandbox/) {bridgeAvailable ? '전환' : '(Vite dev 전용)'}
        </Button>
      </div>

      <div className="fs-sandbox-grid">
        <div className="fs-pane">
          <div className="fs-row">
            <Button size="xs" variant={sideView === 'tree' ? 'primary' : 'outline'} onClick={() => setSideView('tree')}>탐색기</Button>
            <Button size="xs" variant={sideView === 'search' ? 'primary' : 'outline'} onClick={() => setSideView('search')}>본문 검색</Button>
            <Button size="xs" variant="outline" onClick={() => setPaletteOpen(true)}>파일 찾기 (Ctrl+P)</Button>
          </div>
          <div style={{ display: 'flex', gap: '4px' }}>
            <Input size="sm" value={newFileName} onValueChange={setNewFileName} placeholder="경로 입력..." />
            <Button size="sm" variant="subtle" onClick={() => void handleCreate()}>추가</Button>
          </div>
          <div className="fs-explorer">
            {sideView === 'search' ? (
              <SearchView provider={nav.search} onOpen={(group, match) => void openAtLine(group.id, match.line)} />
            ) : (
              <TreeView
                ref={tree}
                provider={nav.tree}
                label="파일 탐색기"
                initialExpanded={['docs']}
                onOpen={(item) => void openFile(item.id)}
                menu={(items) => {
                  const [first] = items;
                  const parent = !first ? null : first.isFolder ? first.id : (nav.tree.getAncestors?.(first.id).at(-1) ?? null);
                  return [
                    { id: 'mkdir', label: '새 폴더', onSelect: () => void createFolder(parent) },
                    ...(first
                      ? [
                          { id: 'rename', label: '이름 바꾸기', shortcut: 'F2', disabled: items.length > 1, onSelect: () => tree.current?.startRename(first.id) },
                          'separator' as const,
                          { id: 'trash', label: `휴지통으로 (${items.length}개)`, danger: true, onSelect: () => void trashAll(items.map((item) => item.id)) },
                        ]
                      : []),
                  ];
                }}
              />
            )}
          </div>
        </div>

        <div className="fs-pane">
          <div className="fs-row" style={{ justifyContent: 'space-between' }}>
            <strong>{selectedPath}</strong>
            <span className="fs-code-pill">version: {expectedVersion?.slice(0, 12) ?? '-'}</span>
          </div>
          {conflictBanner && <Badge variant="danger">{conflictBanner}</Badge>}
          <textarea
            ref={editor}
            aria-label="파일 내용 편집"
            className="fs-textarea"
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
          <div className="fs-row">
            <Button size="sm" variant="primary" onClick={() => void handleSave()}>
              저장 (expectedVersion 검증)
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={mode !== 'memory'}
              onClick={() => void handleSimulateExternal()}
            >
              외부 수정 시뮬레이션
            </Button>
            <Button size="sm" variant="danger" onClick={() => void trashAll([selectedPath])}>
              휴지통 이동
            </Button>
          </div>
        </div>

        <div className="fs-pane">
          <strong style={{ fontSize: 'var(--dd-ui-size-sm)' }}>실시간 Observer 타임라인</strong>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', overflowY: 'auto', maxHeight: '360px' }}>
            {events.length === 0 ? (
              <span style={{ color: 'var(--dd-muted)', fontSize: 'var(--dd-ui-size-xs)' }}>감시 이벤트가 여기에 표시됩니다.</span>
            ) : (
              events.map((ev, idx) => (
                <div
                  key={`${ev.path}-${ev.timestamp}-${idx}`}
                  style={{
                    padding: '6px 8px',
                    borderRadius: 'var(--dd-radius-xs)',
                    border: '1px solid var(--dd-border)',
                    background: 'var(--dd-bg)',
                    fontSize: 'var(--dd-ui-size-xs)',
                  }}
                >
                  <div className="fs-row" style={{ justifyContent: 'space-between' }}>
                    <Badge variant={ev.source === 'external' ? 'warning' : 'outline'}>{ev.source}</Badge>
                    <Badge variant={ev.kind === 'delete' ? 'danger' : 'info'}>{ev.kind}</Badge>
                  </div>
                  <div style={{ marginTop: '4px', fontFamily: 'var(--dd-mono-font)' }}>{ev.path}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const page: FsPageMeta = {
  group: 'sandbox',
  order: 1,
  title: 'Sandbox 콘솔',
  badge: 'live',
  exportPath: "import { createMemoryProvider } from 'filesystem'; import { createLocalLightProvider } from 'filesystem/node';",
  description: '파일 생성/읽기/원자적 저장/충돌(CONFLICT)/휴지통 이동 및 self vs external Observer 이벤트를 직접 테스트하는 샌드박스입니다. 탐색기에서 F2로 이름을 바꾸고, 끌어서 옮기고, 우클릭으로 폴더를 만듭니다.',
  render: (log) => <SandboxPlayground log={log} />,
};

export default page;
