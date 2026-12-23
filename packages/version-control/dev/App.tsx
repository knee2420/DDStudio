import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Card } from 'design-kit/core/layout/card';
import { setTheme, type ThemeMode } from 'design-kit/tokens';
import { FolderGit2, GitCompare, GitMerge, History, ListTree, Table2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  createVersionControl,
  type Checkpoint,
  type WorkspaceFile,
} from '../src/index';
import { TextDiffView } from '../src/react';
import {
  AGENT_UPDATED_FILES,
  INITIAL_FILES,
  SAMPLE_MERGE_BASE,
  SAMPLE_MERGE_EXTERNAL,
  SAMPLE_MERGE_LOCAL,
  SAMPLE_OUTLINE_AFTER,
  SAMPLE_OUTLINE_BEFORE,
} from './samples';

type PageId = 'workspace' | 'text' | 'outline' | 'properties' | 'json' | 'merge';

const PAGES: Array<{ id: PageId; label: string; icon: typeof History }> = [
  { id: 'workspace', label: '체크포인트 · 폴더 Diff', icon: History },
  { id: 'text', label: 'Text · Word Diff', icon: GitCompare },
  { id: 'outline', label: 'Outline (.outline) Diff', icon: ListTree },
  { id: 'properties', label: 'Frontmatter 속성 Diff', icon: Table2 },
  { id: 'json', label: 'JSON Path Diff', icon: FolderGit2 },
  { id: 'merge', label: '3-Way 충돌 병합', icon: GitMerge },
];

export function App() {
  const [page, setPage] = useState<PageId>('workspace');
  const [theme, setThemeState] = useState<ThemeMode>('light');

  // Engine 인스턴스 + 초기 체크포인트 시드
  const [vc] = useState(() => {
    const engine = createVersionControl();
    engine.checkpoints.createCheckpoint(INITIAL_FILES, {
      label: '초기 워크스페이스 기준점',
      authorType: 'human',
      authorId: 'user-local',
      reason: '작업 시작 전 체크포인트',
    });
    return engine;
  });

  const [checkpoints, setCheckpoints] = useState<readonly Checkpoint[]>(() => vc.checkpoints.list());
  const [workingFiles, setWorkingFiles] = useState<WorkspaceFile[]>(INITIAL_FILES);
  const [fromCpId, setFromCpId] = useState('cp-0001');
  const [toCpId, setToCpId] = useState('cp-0001');

  // Text / Word Diff 편집 상태
  const [textBefore, setTextBefore] = useState(INITIAL_FILES[0]!.content);
  const [textAfter, setTextAfter] = useState(AGENT_UPDATED_FILES[0]!.content);
  const [ignoreWs, setIgnoreWs] = useState(false);

  // JSON Diff 편집 상태
  const [jsonBefore, setJsonBefore] = useState(INITIAL_FILES[2]!.content);
  const [jsonAfter, setJsonAfter] = useState(AGENT_UPDATED_FILES[2]!.content);

  // 3-Way Merge 상태
  const [mergeBase, setMergeBase] = useState(SAMPLE_MERGE_BASE);
  const [mergeLocal, setMergeLocal] = useState(SAMPLE_MERGE_LOCAL);
  const [mergeExternal, setMergeExternal] = useState(SAMPLE_MERGE_EXTERNAL);

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'light' ? 'dark' : 'light';
    setThemeState(next);
    setTheme(next);
  };

  const simulateAgentRun = () => {
    const cp = vc.checkpoints.createCheckpoint(AGENT_UPDATED_FILES, {
      label: '에이전트 문서 정비 & 이동 (Run #42)',
      authorType: 'agent',
      authorId: 'doc-builder',
      agentRunId: 'run-42',
      reason: 'architecture.md 보완, notes.md 아카이브 이동, diff-spec.md 신규 작성',
    });
    setWorkingFiles(AGENT_UPDATED_FILES);
    setCheckpoints(vc.checkpoints.list());
    setFromCpId('cp-0001');
    setToCpId(cp.id);
  };

  const simulateDirtyLocalEdit = () => {
    setWorkingFiles((prev) =>
      prev.map((f) =>
        f.path === 'docs/architecture.md'
          ? { ...f, content: `${f.content}\n\n[로컬 미저장 변경 라인]` }
          : f,
      ),
    );
  };

  const wsDiff = useMemo(() => {
    if (!vc.checkpoints.get(fromCpId) || !vc.checkpoints.get(toCpId)) return null;
    return vc.checkpoints.diffCheckpoints(fromCpId, toCpId);
  }, [vc, fromCpId, toCpId, checkpoints]);

  const restorePlan = useMemo(
    () => vc.checkpoints.planRestore('cp-0001', workingFiles),
    [vc, workingFiles, checkpoints],
  );

  const textDiff = useMemo(
    () => vc.diffText(textBefore, textAfter, { ignoreWhitespace: ignoreWs }),
    [vc, textBefore, textAfter, ignoreWs],
  );

  const outlineDiff = useMemo(
    () => vc.diffOutline(SAMPLE_OUTLINE_BEFORE, SAMPLE_OUTLINE_AFTER),
    [vc],
  );

  const fmDiff = useMemo(
    () => vc.diffFrontmatter(textBefore, textAfter),
    [vc, textBefore, textAfter],
  );

  const jsonDiff = useMemo(() => {
    try {
      const a = JSON.parse(jsonBefore) as Record<string, unknown>;
      const b = JSON.parse(jsonAfter) as Record<string, unknown>;
      return { ok: true as const, result: vc.diffJson(a, b) };
    } catch {
      return { ok: false as const };
    }
  }, [vc, jsonBefore, jsonAfter]);

  const mergeResult = useMemo(
    () => vc.merge3(mergeLocal, mergeBase, mergeExternal),
    [vc, mergeLocal, mergeBase, mergeExternal],
  );

  const toCheckpoint = vc.checkpoints.get(toCpId);

  return (
    <div className="vc-app" data-dd-kit>
      <aside className="vc-sidebar">
        <div className="vc-brand">
          <span>version-control</span>
          <Badge variant="accent">비-Git</Badge>
        </div>
        {PAGES.map((p) => {
          const Icon = p.icon;
          return (
            <button
              key={p.id}
              type="button"
              className="vc-nav-item"
              data-active={page === p.id}
              onClick={() => setPage(p.id)}
            >
              <Icon size={14} />
              <span>{p.label}</span>
            </button>
          );
        })}
      </aside>

      <main className="vc-main">
        <header className="vc-topbar">
          <strong>{PAGES.find((p) => p.id === page)?.label}</strong>
          <Button size="sm" variant="outline" onClick={toggleTheme}>
            테마: {theme === 'light' ? '라이트' : '다크'}
          </Button>
        </header>

        <div className="vc-content">
          {page === 'workspace' && (
            <>
              <div className="vc-row-actions">
                <Button variant="primary" size="sm" onClick={simulateAgentRun}>
                  에이전트 수정 1회 시뮬레이션
                </Button>
                <Button variant="outline" size="sm" onClick={simulateDirtyLocalEdit}>
                  로컬 미저장 변경 발생시키기
                </Button>
              </div>

              <div className="vc-grid-2">
                <Card variant="panel">
                  <Card.Header>
                    <Card.Title>체크포인트 타임라인</Card.Title>
                    <Card.Description>비-Git 해시 기반 중복 제거 스냅샷 ({checkpoints.length}개)</Card.Description>
                  </Card.Header>
                  <Card.Content style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {checkpoints.map((cp) => (
                      <div key={cp.id} className="vc-cp-item">
                        <div className="vc-row-actions" style={{ justifyContent: 'space-between' }}>
                          <strong>{cp.id} · {cp.label}</strong>
                          <Badge variant={cp.authorType === 'agent' ? 'info' : 'outline'}>
                            {cp.authorType === 'agent' ? `Agent (${cp.agentRunId ?? '-'})` : 'Human'}
                          </Badge>
                        </div>
                        <span style={{ fontSize: 'var(--dd-ui-size-xs)', color: 'var(--dd-muted)' }}>
                          파일 {Object.keys(cp.files).length}개 · 사이드카 Annotation {cp.annotations.length}건
                        </span>
                      </div>
                    ))}
                  </Card.Content>
                </Card>

                <Card variant="outlined">
                  <Card.Header>
                    <Card.Title>Restore Dry-run 미리보기 (→ cp-0001)</Card.Title>
                    <Card.Description>현재 작업 상태 대비 복원 예정 파일 및 충돌 경고</Card.Description>
                  </Card.Header>
                  <Card.Content style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div className="vc-row-actions">
                      <Badge variant="accent">복원 쓰기 {restorePlan.toWrite.length}</Badge>
                      <Badge variant="danger">삭제 대상 {restorePlan.toDelete.length}</Badge>
                      <Badge variant={restorePlan.conflicts.length > 0 ? 'warning' : 'success'}>
                        충돌 {restorePlan.conflicts.length}
                      </Badge>
                    </div>
                    {restorePlan.conflicts.map((c) => (
                      <div key={c.path} style={{ fontSize: 'var(--dd-ui-size-xs)', color: 'var(--dd-warning)' }}>
                        ⚠ {c.path} ({c.reason})
                      </div>
                    ))}
                  </Card.Content>
                </Card>
              </div>

              {wsDiff && (
                <>
                  <div className="vc-row-actions">
                    <strong>비교: {fromCpId} ↔ {toCpId}</strong>
                    <Badge variant="success">+{wsDiff.stats.added}</Badge>
                    <Badge variant="info">~{wsDiff.stats.modified}</Badge>
                    <Badge variant="danger">-{wsDiff.stats.deleted}</Badge>
                    <Badge variant="accent">moved {wsDiff.stats.moved}</Badge>
                    <Badge variant="outline">renamed {wsDiff.stats.renamed}</Badge>
                  </div>

                  <table className="vc-table">
                    <thead>
                      <tr>
                        <th>상태</th>
                        <th>경로</th>
                        <th>이전 경로</th>
                        <th>Annotation 사이드카</th>
                      </tr>
                    </thead>
                    <tbody>
                      {wsDiff.entries.length === 0 ? (
                        <tr><td colSpan={4}>변경된 파일이 없습니다. 상단 시뮬레이션 버튼을 눌러 보세요.</td></tr>
                      ) : (
                        wsDiff.entries.map((entry) => {
                          const note = toCheckpoint?.annotations.find((a) => a.target === entry.path);
                          return (
                            <tr key={`${entry.kind}:${entry.path}`}>
                              <td><Badge variant={entry.kind === 'added' ? 'success' : entry.kind === 'deleted' ? 'danger' : entry.kind === 'moved' ? 'accent' : 'info'}>{entry.kind}</Badge></td>
                              <td><code>{entry.path}</code></td>
                              <td><code>{entry.oldPath ?? '-'}</code></td>
                              <td>{note ? `${note.authorType}: ${note.reason}` : '-'}</td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>

                  {wsDiff.folders.length > 0 && (
                    <div>
                      <h3 style={{ margin: '0 0 8px', fontSize: 'var(--dd-ui-size)' }}>폴더별 Rollup 집계</h3>
                      <table className="vc-table">
                        <thead>
                          <tr>
                            <th>폴더</th>
                            <th>추가</th>
                            <th>수정</th>
                            <th>이동</th>
                            <th>삭제</th>
                            <th>합계</th>
                          </tr>
                        </thead>
                        <tbody>
                          {wsDiff.folders.map((f) => (
                            <tr key={f.folder}>
                              <td><code>{f.folder}</code></td>
                              <td>{f.added}</td>
                              <td>{f.modified}</td>
                              <td>{f.moved + f.renamed}</td>
                              <td>{f.deleted}</td>
                              <td><strong>{f.total}</strong></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {page === 'text' && (
            <>
              <section aria-label="파일 비교 화면">
                <TextDiffView path="architecture.md" before={textBefore} after={textAfter} theme={theme === 'dark' ? 'dark' : 'light'} />
              </section>
              <div className="vc-row-actions">
                <Badge variant="success">추가 {textDiff.stats.addedLines}줄</Badge>
                <Badge variant="danger">삭제 {textDiff.stats.removedLines}줄</Badge>
                <Button size="sm" variant="outline" onClick={() => setIgnoreWs((v) => !v)}>
                  공백 무시: {ignoreWs ? '켜짐' : '꺼짐'}
                </Button>
              </div>
              <div className="vc-grid-2">
                <textarea className="vc-textarea" value={textBefore} onChange={(e) => setTextBefore(e.target.value)} aria-label="이전 텍스트" />
                <textarea className="vc-textarea" value={textAfter} onChange={(e) => setTextAfter(e.target.value)} aria-label="이후 텍스트" />
              </div>
              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 'var(--dd-ui-size)' }}>인라인 단어(Word) 하이라이트</h3>
                <div className="vc-diff-box">
                  {textDiff.inlineWords.map((sp, i) => (
                    <span
                      key={i}
                      className={sp.kind === 'added' ? 'vc-span-added' : sp.kind === 'removed' ? 'vc-span-removed' : undefined}
                    >
                      {sp.value}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 'var(--dd-ui-size)' }}>줄(Line) Diff</h3>
                <div className="vc-diff-box">
                  {textDiff.lines.map((ln, i) => (
                    <div
                      key={i}
                      className={ln.kind === 'added' ? 'vc-line-added' : ln.kind === 'removed' ? 'vc-line-removed' : undefined}
                    >
                      {ln.value}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {page === 'outline' && (
            <>
              <div className="vc-row-actions">
                <Badge variant="success">추가 {outlineDiff.stats.added}</Badge>
                <Badge variant="danger">삭제 {outlineDiff.stats.removed}</Badge>
                <Badge variant="info">수정 {outlineDiff.stats.modified}</Badge>
                <Badge variant="accent">이동 {outlineDiff.stats.moved}</Badge>
              </div>
              <table className="vc-table">
                <thead>
                  <tr>
                    <th>노드 ID</th>
                    <th>변화 유형</th>
                    <th>이전</th>
                    <th>이후</th>
                  </tr>
                </thead>
                <tbody>
                  {outlineDiff.entries.map((entry) => (
                    <tr key={entry.nodeId}>
                      <td><code>{entry.nodeId}</code></td>
                      <td>
                        <div className="vc-row-actions">
                          {entry.changes.map((tag) => (
                            <Badge key={tag} variant={tag === 'added' ? 'success' : tag === 'removed' ? 'danger' : tag === 'moved' || tag === 'reparented' ? 'accent' : 'info'}>
                              {tag}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td>{entry.oldText ?? '-'}</td>
                      <td>{entry.newText ?? '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {page === 'properties' && (
            <table className="vc-table">
              <thead>
                <tr>
                  <th>속성 키</th>
                  <th>변화</th>
                  <th>이전 값</th>
                  <th>이후 값</th>
                </tr>
              </thead>
              <tbody>
                {fmDiff.entries.map((e) => (
                  <tr key={e.key}>
                    <td><code>{e.key}</code></td>
                    <td><Badge variant={e.kind === 'added' ? 'success' : e.kind === 'removed' ? 'danger' : 'info'}>{e.kind}</Badge></td>
                    <td><code>{JSON.stringify(e.oldValue)}</code></td>
                    <td><code>{JSON.stringify(e.newValue)}</code></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {page === 'json' && (
            <>
              <div className="vc-grid-2">
                <textarea className="vc-textarea" value={jsonBefore} onChange={(e) => setJsonBefore(e.target.value)} aria-label="이전 JSON" />
                <textarea className="vc-textarea" value={jsonAfter} onChange={(e) => setJsonAfter(e.target.value)} aria-label="이후 JSON" />
              </div>
              {jsonDiff.ok ? (
                <table className="vc-table">
                  <thead>
                    <tr>
                      <th>유형</th>
                      <th>JSON Path</th>
                      <th>이전 값</th>
                      <th>이후 값</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jsonDiff.result.entries.map((e) => (
                      <tr key={`${e.type}:${e.path}`}>
                        <td><Badge variant={e.type === 'CREATE' ? 'success' : e.type === 'REMOVE' ? 'danger' : 'info'}>{e.type}</Badge></td>
                        <td><code>{e.path}</code></td>
                        <td><code>{JSON.stringify(e.oldValue)}</code></td>
                        <td><code>{JSON.stringify(e.value)}</code></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <Badge variant="danger">올바른 JSON 형식이 아닙니다.</Badge>
              )}
            </>
          )}

          {page === 'merge' && (
            <>
              <div className="vc-grid-3">
                <div>
                  <div style={{ marginBottom: '4px', fontWeight: 600 }}>Base (공통 조상)</div>
                  <textarea className="vc-textarea" value={mergeBase} onChange={(e) => setMergeBase(e.target.value)} aria-label="Base 텍스트" />
                </div>
                <div>
                  <div style={{ marginBottom: '4px', fontWeight: 600 }}>Local (내 편집)</div>
                  <textarea className="vc-textarea" value={mergeLocal} onChange={(e) => setMergeLocal(e.target.value)} aria-label="Local 텍스트" />
                </div>
                <div>
                  <div style={{ marginBottom: '4px', fontWeight: 600 }}>External (에이전트/외부)</div>
                  <textarea className="vc-textarea" value={mergeExternal} onChange={(e) => setMergeExternal(e.target.value)} aria-label="External 텍스트" />
                </div>
              </div>
              <div className="vc-row-actions">
                <Badge variant={mergeResult.hasConflicts ? 'warning' : 'success'}>
                  {mergeResult.hasConflicts ? `충돌 ${mergeResult.conflicts.length}건 발생` : '자동 병합 완료'}
                </Badge>
              </div>
              <div className="vc-diff-box">{mergeResult.mergedText}</div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
