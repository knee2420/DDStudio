import { Tree } from 'design-kit/core/composite/tree';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Toast } from 'design-kit/core/overlays/toast';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type DirEntry, type FileSystemEvent, type FileSystemProvider } from '../../src/index';
import type { FsPageMeta } from '../page';
import {
  buildTreeFromEntries,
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

  const [entries, setEntries] = useState<DirEntry[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('README.md');
  const [content, setContent] = useState<string>('');
  const [expectedVersion, setExpectedVersion] = useState<string | undefined>(undefined);
  const [newFileName, setNewFileName] = useState<string>('notes/draft.md');
  const [events, setEvents] = useState<FileSystemEvent[]>([]);
  const [conflictBanner, setConflictBanner] = useState<string | null>(null);
  const toast = Toast.useToastManager();

  const logRef = useRef(log);
  logRef.current = log;

  const refreshList = useCallback(async () => {
    const list = await provider.listDir('', { recursive: true });
    setEntries(list);
  }, [provider]);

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
    void refreshList().then(() => openFile('README.md'));
    const unsub = provider.watch(null, (batch) => {
      setEvents((prev) => [...batch.reverse(), ...prev].slice(0, 25));
      void refreshList();
    });
    return unsub;
  }, [provider, refreshList, openFile]);

  const treeNodes = useMemo(() => buildTreeFromEntries(entries), [entries]);

  const handleSave = async () => {
    try {
      const stat = await provider.writeFile(selectedPath, content, { expectedVersion });
      setExpectedVersion(stat.version);
      setConflictBanner(null);
      toast.add({ title: '원자적 저장 완료', description: `${stat.path} (v=${stat.version?.slice(0, 8)})`, type: 'success' });
      log(`Saved ${stat.path} -> ${stat.version?.slice(0, 8)}`);
      await refreshList();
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
      await refreshList();
      await openFile(newFileName);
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

  const handleDelete = async () => {
    try {
      await provider.moveToTrash(selectedPath);
      await refreshList();
      log(`Moved to trash: ${selectedPath}`);
    } catch (err) {
      log(`Trash failed: ${(err as Error).message}`);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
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
          <strong style={{ fontSize: 'var(--dd-ui-size-sm)' }}>워크스페이스 트리</strong>
          <div style={{ display: 'flex', gap: '4px' }}>
            <Input size="sm" value={newFileName} onValueChange={setNewFileName} placeholder="경로 입력..." />
            <Button size="sm" variant="subtle" onClick={() => void handleCreate()}>추가</Button>
          </div>
          <Tree
            rootId="root"
            nodes={treeNodes}
            initialExpandedItems={['docs', 'notes', 'assets']}
            onSelect={(ids) => {
              const target = ids[0];
              if (target && !treeNodes[target]?.children) void openFile(target);
            }}
          />
        </div>

        <div className="fs-pane">
          <div className="fs-row" style={{ justifyContent: 'space-between' }}>
            <strong>{selectedPath}</strong>
            <span className="fs-code-pill">version: {expectedVersion?.slice(0, 12) ?? '-'}</span>
          </div>
          {conflictBanner && <Badge variant="danger">{conflictBanner}</Badge>}
          <textarea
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
            <Button size="sm" variant="danger" onClick={() => void handleDelete()}>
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
  description: '파일 생성/읽기/원자적 저장/충돌(CONFLICT)/휴지통 이동 및 self vs external Observer 이벤트를 직접 테스트하는 샌드박스입니다.',
  render: (log) => <SandboxPlayground log={log} />,
};

export default page;
