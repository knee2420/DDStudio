import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { useState } from 'react';
import type { CompanionAction } from '../../src/index';
import { api, usePoll } from '../api';
import type { CompanionConsoleView } from '../consoleTypes';
import '../dev.css';

type DetailTab = 'snapshot' | 'markdown' | 'structured' | 'capture' | 'network';

function CompanionConsole({ log }: { log: (message: string) => void }) {
  const [view, setView] = usePoll<CompanionConsoleView>('companionView', 300);
  const [url, setUrl] = useState('');
  const [activeTabId, setActiveTabId] = useState<string>('');
  const [actionKind, setActionKind] = useState<'click' | 'type' | 'scroll' | 'navigate'>('type');
  const [target, setTarget] = useState('');
  const [text, setText] = useState('');
  const [detailTab, setDetailTab] = useState<DetailTab>('snapshot');
  const [error, setError] = useState<string | null>(null);

  const act = (label: string, method: string, input: unknown = {}) => {
    setError(null);
    return api<CompanionConsoleView>(method, input).then(
      (next) => {
        setView(next);
        if (next.lastPage?.tabId) setActiveTabId(next.lastPage.tabId);
        else if (next.tabs.length > 0 && !next.tabs.some((t) => t.tabId === activeTabId)) setActiveTabId(next.tabs[0]!.tabId);
        log(label);
      },
      (e: Error) => {
        setError(e.message);
        log(`${label}: ${e.message}`);
      },
    );
  };

  if (!view) return <p>동승 브라우저와 브리지 서버를 띄우는 중…</p>;

  const selectedTabId = view.tabs.some((t) => t.tabId === activeTabId) ? activeTabId : (view.lastPage?.tabId ?? view.tabs[0]?.tabId ?? '');

  const runAction = () => {
    if (!selectedTabId) return;
    const isRef = /^e\d+$/.test(target.trim());
    let action: CompanionAction;
    if (actionKind === 'click') {
      action = isRef ? { kind: 'click', ref: target.trim() } : { kind: 'click', selector: target.trim() };
    } else if (actionKind === 'type') {
      action = isRef
        ? { kind: 'type', ref: target.trim(), text, clear: true }
        : { kind: 'type', selector: target.trim(), text, clear: true };
    } else if (actionKind === 'scroll') {
      action = { kind: 'scroll', direction: (target.trim() as 'down' | 'up' | 'top' | 'bottom') || 'down', amount: 500 };
    } else {
      action = { kind: 'navigate', url: text || target };
    }
    void act(`동작: ${actionKind} ${target}`, 'companionAct', { tabId: selectedTabId, action });
  };

  return (
    <>
      <section className="wc-card" aria-label="동승 브라우저 연결">
        <div className="db-row">
          <strong>동승 엔진 선택</strong>
          <Button size="sm" variant={view.source === 'electron' ? 'primary' : 'outline'} onClick={() => void act('내장 Electron CDP 선택', 'companionSwitch', { source: 'electron' })}>
            내장 Electron CDP
          </Button>
          <Button size="sm" variant={view.source === 'extension' ? 'primary' : 'outline'} onClick={() => void act('Chrome 확장 브리지 선택', 'companionSwitch', { source: 'extension' })}>
            Chrome MV3 확장 (실제 브라우저)
          </Button>
          <Badge variant={view.status.state === 'connected' ? 'success' : 'warning'} data-testid="companion-state">
            {view.status.state === 'connected' ? `연결됨 (${view.status.browser ?? view.source})` : '확장 연결 대기'}
          </Badge>
          <Button size="xs" variant="ghost" onClick={() => void act('즉시 연결 끊기 (Kill Switch)', 'companionDisconnect')}>
            Kill Switch (전체 끊기)
          </Button>
        </div>
        <div className="db-row">
          <span>로컬 브리지: <code>127.0.0.1:{view.bridgePort}</code></span>
          <span>6자리 페어링 코드: <span className="wc-code-pill" data-testid="pairing-code">{view.pairingCode}</span></span>
          <Button size="xs" variant="outline" onClick={() => void act('페어링 코드 재발급', 'companionRotateCode')}>코드 재발급</Button>
          <Badge variant={view.bridgeStatus.state === 'connected' ? 'success' : 'outline'}>
            확장 브리지: {view.bridgeStatus.state === 'connected' ? '연결됨' : '미연결'}
          </Badge>
        </div>
        <p className="db-description">
          실제 Chrome/Edge/Whale에서 테스트하려면 <code>chrome://extensions</code> → 개발자 모드 → 압축해제된 확장 프로그램 로드에서 <code>{view.extensionPath}</code>를 선택하고 위 포트와 페어링 코드를 입력하세요.
        </p>
      </section>

      <section className="wc-card" aria-label="보안 가드 정책">
        <div className="db-row">
          <strong>보안 가드 (createCompanionGuard)</strong>
          <Badge variant="outline">동시 탭 상한 {view.policy.maxConcurrentTabs}개</Badge>
          <Badge variant="outline">최소 간격 {view.policy.minGapMs}ms</Badge>
          <Badge variant="warning">민감 도메인 차단 {view.policy.blockedSites.length}개</Badge>
          <label>
            <input
              type="checkbox"
              checked={view.policy.autoApprove}
              onChange={(event) => void act(`자동 승인 ${event.target.checked ? '켜기' : '끄기'}`, 'companionAutoApprove', { enabled: event.target.checked })}
            />{' '}
            쓰기 동작 자동 승인 (시험용)
          </label>
        </div>
      </section>

      {view.pendingApproval && (
        <section className="wc-question" aria-label="쓰기 동작 승인">
          <h3>동승 브라우저 쓰기 동작을 허락할까요?</h3>
          <p>{view.pendingApproval.reason}</p>
          <p><small>탭: {view.pendingApproval.url} · 동작: <code>{JSON.stringify(view.pendingApproval.action)}</code></small></p>
          <div className="db-row">
            <Button size="sm" variant="primary" onClick={() => void act('쓰기 동작 허락', 'companionApprove', { approved: true })}>허락하고 실행</Button>
            <Button size="sm" variant="ghost" onClick={() => void act('쓰기 동작 거절', 'companionApprove', { approved: false })}>거절</Button>
          </div>
        </section>
      )}

      <section className="wc-section" aria-label="탭 열기">
        <div className="db-row">
          {view.quickUrls.map((item) => (
            <Button key={item.label} size="xs" variant="outline" onClick={() => void act(`탭 열기: ${item.label}`, 'companionOpen', { url: item.url })}>
              {item.label}
            </Button>
          ))}
        </div>
        <form className="wc-address" onSubmit={(event) => (event.preventDefault(), void act(`탭 열기: ${url}`, 'companionOpen', { url }))}>
          <Input aria-label="동승 탭 주소" placeholder="https:// 동승 브라우저로 열 주소" value={url} onChange={(event) => setUrl(event.target.value)} />
          <Button size="sm" variant="primary" type="submit" disabled={!url.trim()}>탭 열기</Button>
        </form>
      </section>

      {error && <p role="alert" data-testid="companion-error">{error}</p>}
      {view.lastAction && (
        <p data-testid="last-action">
          최근 동작 결과: <Badge variant={view.lastAction.ok ? 'success' : 'danger'}>{view.lastAction.ok ? '성공' : view.lastAction.code}</Badge>{' '}
          {view.lastAction.ok ? (view.lastAction.title || view.lastAction.url) : view.lastAction.message}
        </p>
      )}

      <section className="wc-section" aria-label="열린 동승 탭">
        <h3>열린 동승 탭 ({view.tabs.length})</h3>
        {view.tabs.length === 0 ? (
          <p>열려 있는 탭이 없습니다. 위 빠른 버튼이나 주소 입력창으로 탭을 여세요.</p>
        ) : (
          <table className="db-spec-table wc-table">
            <thead><tr><th>탭</th><th>그룹</th><th>동작</th></tr></thead>
            <tbody>
              {view.tabs.map((t) => (
                <tr key={t.tabId}>
                  <td className="wc-output">
                    <strong>{t.title}</strong>{t.tabId === selectedTabId && <> <Badge variant="accent">선택됨</Badge></>}<br />
                    <small>{t.url}</small>
                  </td>
                  <td>{t.group ?? '-'}</td>
                  <td>
                    <div className="db-row">
                      <Button size="xs" variant="outline" onClick={() => (setActiveTabId(t.tabId), void act(`탭 읽기: ${t.tabId}`, 'companionRead', { tabId: t.tabId, mode: 'snapshot' }))}>읽기</Button>
                      <Button size="xs" variant="outline" onClick={() => (setActiveTabId(t.tabId), setDetailTab('capture'), void act(`화면 캡처: ${t.tabId}`, 'companionCapture', { tabId: t.tabId }))}>캡처</Button>
                      <Button size="xs" variant="outline" onClick={() => (setActiveTabId(t.tabId), setDetailTab('network'), void act(`네트워크 조회: ${t.tabId}`, 'companionNetwork', { tabId: t.tabId }))}>네트워크</Button>
                      <Button size="xs" variant="ghost" onClick={() => void act(`탭 닫기: ${t.tabId}`, 'companionClose', { tabId: t.tabId })}>닫기</Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {selectedTabId && (
        <section className="wc-section" aria-label="페이지 상호작용">
          <h3>페이지 상호작용 (act)</h3>
          <div className="wc-act-bar">
            <select aria-label="동작 종류" value={actionKind} onChange={(event) => setActionKind(event.target.value as typeof actionKind)}>
              <option value="type">type (입력)</option>
              <option value="click">click (클릭)</option>
              <option value="scroll">scroll (스크롤)</option>
              <option value="navigate">navigate (이동)</option>
            </select>
            <Input aria-label="대상 ref 또는 선택자" placeholder="e1 또는 #query-input (아래 스냅샷에서 클릭 가능)" value={target} onChange={(event) => setTarget(event.target.value)} />
            <Input aria-label="입력 값" placeholder="입력할 글자 또는 이동 주소" value={text} onChange={(event) => setText(event.target.value)} />
            <Button size="sm" variant="primary" onClick={runAction}>동작 실행</Button>
          </div>
        </section>
      )}

      {view.lastPage && (
        <section className="wc-section" aria-label="동승 탭 결과">
          <div className="db-row">
            <strong>{view.lastPage.title}</strong>
            {view.lastPage.frameCount > 0 && <Badge variant="outline">iframe {view.lastPage.frameCount}개</Badge>}
            {(view.lastPage.snapshot?.redactedCount ?? 0) > 0 && <Badge variant="warning">민감 입력 마스킹 {view.lastPage.snapshot!.redactedCount}건</Badge>}
            <Button size="xs" variant={detailTab === 'snapshot' ? 'primary' : 'outline'} onClick={() => setDetailTab('snapshot')}>
              접근성 스냅샷 ({view.lastPage.snapshot?.nodes.length ?? 0})
            </Button>
            <Button size="xs" variant={detailTab === 'markdown' ? 'primary' : 'outline'} onClick={() => setDetailTab('markdown')}>
              Markdown ({view.lastPage.markdown.length.toLocaleString()}자)
            </Button>
            <Button size="xs" variant={detailTab === 'structured' ? 'primary' : 'outline'} disabled={!view.lastPage.structured} onClick={() => setDetailTab('structured')}>
              구조화 ({view.lastPage.structured?.items.length ?? 0}항목·{view.lastPage.structured?.tables.length ?? 0}표)
            </Button>
            <Button size="xs" variant={detailTab === 'capture' ? 'primary' : 'outline'} disabled={!view.lastCaptureDataUrl} onClick={() => setDetailTab('capture')}>
              스크린샷
            </Button>
            <Button size="xs" variant={detailTab === 'network' ? 'primary' : 'outline'} onClick={() => setDetailTab('network')}>
              네트워크 ({view.network.length})
            </Button>
          </div>

          {detailTab === 'snapshot' && view.lastPage.snapshot && (
            <>
              <div className="db-row">
                {view.lastPage.snapshot.nodes.slice(0, 14).map((node) => (
                  <Button
                    key={node.ref}
                    size="xs"
                    variant={node.sensitive ? 'ghost' : 'outline'}
                    onClick={() => {
                      setTarget(node.ref);
                      setActionKind(node.role === 'textbox' || node.role === 'searchbox' ? 'type' : 'click');
                    }}
                  >
                    [{node.ref}] {node.role}: {node.name.slice(0, 20)}{node.sensitive ? ' 🔒' : ''}
                  </Button>
                ))}
              </div>
              <pre className="wc-pre" data-testid="companion-snapshot">{view.lastPage.snapshot.outline}</pre>
            </>
          )}
          {detailTab === 'markdown' && <pre className="wc-pre" data-testid="companion-markdown">{view.lastPage.markdown}</pre>}
          {detailTab === 'structured' && view.lastPage.structured && (
            <pre className="wc-pre" data-testid="companion-structured">{JSON.stringify(view.lastPage.structured, null, 2)}</pre>
          )}
          {detailTab === 'capture' && view.lastCaptureDataUrl && (
            <img className="wc-shot" src={view.lastCaptureDataUrl} alt="동승 브라우저 캡처" data-testid="companion-capture" />
          )}
          {detailTab === 'network' && (
            <table className="db-spec-table wc-table" data-testid="companion-network">
              <thead><tr><th>메서드</th><th>상태</th><th>종류</th><th>주소 (토큰 자동 마스킹)</th></tr></thead>
              <tbody>
                {view.network.map((entry, idx) => (
                  <tr key={`${entry.url}-${idx}`}>
                    <td>{entry.method}</td>
                    <td>{entry.status ?? '-'}</td>
                    <td>{entry.resourceType ?? '-'}</td>
                    <td className="wc-output">{entry.url}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </>
  );
}

export default {
  group: '써 보기',
  order: 20,
  title: '동승 브라우저',
  badge: 'Chrome MV3 + Electron CDP',
  exportPath: 'web-crawler',
  description: '사용자의 실제 Chrome 확장 또는 내장 Electron CDP 탭에 동승해 접근성 스냅샷([eN]), 민감 필드 마스킹, 쓰기 승인 게이트, PNG 캡처, 네트워크 로그를 실시간으로 시험합니다.',
  render: (log) => <CompanionConsole log={log} />,
} satisfies BookPage;
