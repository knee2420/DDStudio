import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Progress } from 'design-kit/core/display/progress';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { DEFAULT_PROVIDERS, RendererView } from 'renderer/react';
import { useMemo, useState } from 'react';
import type { CrawlMode, CrawlScope, ExtractMode } from '../../src/index';
import { api, usePoll } from '../api';
import { QuestionCard } from '../components/QuestionCard';
import { PRESETS, type ConsoleView, type PageRow, type PageView } from '../consoleTypes';
import '../dev.css';

const STATE = { reading: { text: '읽는 중', variant: 'accent' }, read: { text: '읽음', variant: 'success' }, failed: { text: '못 읽음', variant: 'danger' } } as const;
const STATUS = { running: '하는 중', asking: '답을 기다림', done: '끝남', stopped: '멈춤', broken: '고장' };
type ViewTab = 'html' | 'markdown' | 'structured' | 'snapshot';

function Row({ page, onOpen }: { page: PageRow; onOpen: () => void }) {
  return (
    <tr>
      <td className="wc-output">{page.title ?? page.url}{page.title && <><br /><small>{page.url}</small></>}</td>
      <td>
        <Badge variant={STATE[page.state].variant}>{STATE[page.state].text}</Badge>{' '}
        {page.via === 'companion' && <Badge variant="accent">동승 브라우저</Badge>}{' '}
        {page.drawn && <Badge variant="outline">그려서 읽음</Badge>}{' '}
        {page.signedIn && <Badge variant="warning">내 계정</Badge>}{' '}
        {(page.frameCount ?? 0) > 0 && <Badge variant="outline">iframe {page.frameCount}개</Badge>}{' '}
        {(page.structuredCount ?? 0) > 0 && <Badge variant="outline">구조화 {page.structuredCount}건</Badge>}{' '}
        {(page.redactedCount ?? 0) > 0 && <Badge variant="warning">마스킹 {page.redactedCount}건</Badge>}
      </td>
      <td className="wc-output">{page.note}</td>
      <td>{page.state === 'read' && <Button size="xs" variant="outline" aria-label={`${page.title} 보기`} onClick={onOpen}>보기</Button>}</td>
    </tr>
  );
}

function Console({ log }: { log: (message: string) => void }) {
  const [view, setView] = usePoll<ConsoleView>('view', 200);
  const [look, setLook] = useState('상황을 하나 고르면 바로 맡깁니다. 먼저 읽어도 되는지 묻습니다.');
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  const [scope, setScope] = useState<CrawlScope>('page');
  const [mode, setMode] = useState<CrawlMode>('auto');
  const [extractMode, setExtractMode] = useState<ExtractMode>('auto');
  const [open, setOpen] = useState<PageView | null>(null);
  const [tab, setTab] = useState<ViewTab>('html');

  const act = (label: string, method: string, input: unknown = {}) => {
    setError(null);
    return api<ConsoleView>(method, input).then(
      (next) => (setView(next), log(label)),
      (e: Error) => (setError(e.message), log(`${label}: ${e.message}`)),
    );
  };
  const source = useMemo(() => open && { id: open.url, name: `${open.title}.html`, mime: 'text/html', url: open.url, bytes: new TextEncoder().encode(open.html) }, [open]);
  if (!view) return <p>Electron을 띄우는 중…</p>;
  const { run, grants } = view;
  return (
    <>
      <div className="db-row">
        {PRESETS.map(({ id, title, look: text }) => (
          <Button key={id} size="sm" variant="outline" onClick={() => (setLook(`볼 것: ${text}`), setOpen(null), setTab('html'), void act(`맡김: ${title}`, 'start', { id }))}>{title}</Button>
        ))}
        <Button size="sm" variant="ghost" onClick={() => (setOpen(null), void act('처음부터', 'reset'))}>처음부터</Button>
      </div>
      <p className="db-description">{look}</p>
      <form className="wc-address" onSubmit={(event) => (event.preventDefault(), setOpen(null), setTab('html'), void act(`맡김: ${url}`, 'start', { url, scope, mode, extractMode }))}>
        <Input aria-label="진짜 주소" placeholder="https:// 진짜 주소도 됩니다" value={url} onChange={(event) => setUrl(event.target.value)} />
        <select aria-label="범위" value={scope} onChange={(event) => setScope(event.target.value as CrawlScope)}>
          <option value="page">이 주소만</option>
          <option value="section">이 폴더 아래 20쪽</option>
          <option value="site">사이트에서 20쪽</option>
        </select>
        <select aria-label="수집 경로" value={mode} onChange={(event) => setMode(event.target.value as CrawlMode)}>
          <option value="auto">자동 (막히면 동승)</option>
          <option value="background">백그라운드만</option>
          <option value="companion">동승 브라우저</option>
        </select>
        <select aria-label="추출 방식" value={extractMode} onChange={(event) => setExtractMode(event.target.value as ExtractMode)}>
          <option value="auto">자동 추출</option>
          <option value="article">기사 (Defuddle)</option>
          <option value="structured">구조화 (검색·표)</option>
          <option value="snapshot">접근성 스냅샷</option>
        </select>
        <Button size="sm" variant="primary" type="submit" disabled={!url.trim()}>읽기</Button>
      </form>
      <div className="db-row">
        <Badge variant={view.companionStatus.state === 'connected' ? 'success' : 'outline'}>
          동승: {view.companionSource === 'extension' ? 'Chrome 확장' : '내장 Electron CDP'} ({view.companionStatus.state === 'connected' ? '연결됨' : '대기'})
        </Badge>
        <small>확장 브리지 `127.0.0.1:{view.bridgePort}` · 페어링 코드 `{view.pairingCode}` · <a href="#/companion">동승 콘솔 열기</a></small>
      </div>
      {error && <p role="alert">{error}</p>}
      {run?.question && <QuestionCard key={run.question.kind + run.question.sites.join()} question={run.question} onAnswer={(answer) => void act(answer.allow.length > 0 ? `허락: ${answer.allow.join(', ')}` : '거절', 'answer', answer)} onSignIn={() => act('로그인 창이 닫힘', 'signIn')} />}
      {run && (
        <section className="wc-section" aria-label="진행">
          <div className="db-row">
            <strong>{run.title}</strong>
            <span data-testid="status">{STATUS[run.status]} · 읽음 {run.pages.filter(({ state }) => state === 'read').length} · 못 읽음 {run.pages.filter(({ state }) => state === 'failed').length}{run.left > 0 && ` · 한도 때문에 남긴 것 ${run.left}`}</span>
            {(run.status === 'running' || run.status === 'asking') && <Button size="xs" variant="outline" onClick={() => void act('멈춤', 'stop')}>멈추기</Button>}
          </div>
          {run.doing && <p>{run.doing}</p>}
          {run.total > 0 && <Progress value={run.pages.filter(({ state }) => state !== 'reading').length} max={Math.max(run.total, run.pages.length)} aria-label="진행률"><Progress.Track><Progress.Indicator /></Progress.Track></Progress>}
          {open && (
            <section className="wc-section" aria-label="읽은 페이지 보기">
              <div className="db-row">
                <strong>{open.title}</strong>
                <Button size="xs" variant={tab === 'html' ? 'primary' : 'outline'} onClick={() => setTab('html')}>본문 HTML</Button>
                <Button size="xs" variant={tab === 'markdown' ? 'primary' : 'outline'} onClick={() => setTab('markdown')}>Markdown ({open.markdown.length.toLocaleString()}자)</Button>
                <Button size="xs" variant={tab === 'structured' ? 'primary' : 'outline'} disabled={!open.structured} onClick={() => setTab('structured')}>
                  구조화 ({(open.structured?.items.length ?? 0)}항목·{(open.structured?.tables.length ?? 0)}표)
                </Button>
                <Button size="xs" variant={tab === 'snapshot' ? 'primary' : 'outline'} disabled={!open.snapshot} onClick={() => setTab('snapshot')}>
                  스냅샷 ({open.snapshot?.nodes.length ?? 0}노드)
                </Button>
              </div>
              {tab === 'html' && source && (
                <div className="wc-viewer" data-testid="viewer">
                  <RendererView providers={DEFAULT_PROVIDERS} source={source} onOpenLink={(address) => log(`링크: ${address}`)} onCite={({ quote }) => log(`인용: ${quote}`)} />
                </div>
              )}
              {tab === 'markdown' && <pre className="wc-pre" data-testid="markdown-view">{open.markdown}</pre>}
              {tab === 'structured' && open.structured && (
                <pre className="wc-pre" data-testid="structured-view">{JSON.stringify(open.structured, null, 2)}</pre>
              )}
              {tab === 'snapshot' && open.snapshot && (
                <pre className="wc-pre" data-testid="snapshot-view">
                  {`# ${open.snapshot.title} (${open.snapshot.url})\n민감 필드 마스킹: ${open.snapshot.redactedCount}건\n\n${open.snapshot.outline}`}
                </pre>
              )}
            </section>
          )}
          <table className="db-spec-table wc-table">
            <thead><tr><th>쪽</th><th>상태</th><th>내용</th><th>동작</th></tr></thead>
            <tbody>{run.pages.map((page) => <Row key={page.url} page={page} onOpen={() => void api<PageView | null>('page', { url: page.url }).then((next) => (setOpen(next), setTab('html')))} />)}</tbody>
          </table>
        </section>
      )}
      <section className="wc-section" aria-label="준 허락">
        <h3>지금까지 준 허락</h3>
        {grants.length === 0 && <p>없음</p>}
        {[...new Set(grants.map(({ site }) => site))].map((site) => {
          const own = grants.filter((grant) => grant.site === site);
          return (
            <div key={site} className="db-row">
              {site} <Badge variant="outline">{own.some(({ run: only }) => only === null) ? '앞으로도' : '이번만'}</Badge>{own.some(({ signedIn }) => signedIn) && <Badge variant="warning">내 계정</Badge>}
              <Button size="xs" variant="ghost" aria-label={`${site} 허락 거두기`} onClick={() => void act(`거둠: ${site}`, 'revoke', { site })}>거두기</Button>
            </div>
          );
        })}
      </section>
      <p className="db-description">{view.engine}</p>
    </>
  );
}

export default {
  group: '써 보기',
  order: 10,
  title: '크롤 콘솔',
  badge: '7 상황 + 진짜 주소',
  exportPath: 'web-crawler',
  description: '허락·수집 경로(자동/백그라운드/동승)·추출 모드(Defuddle/구조화/접근성 스냅샷)를 직접 조합해 시험합니다.',
  spec: [
    { name: 'createWebCrawler', type: '({ agentName, request, browser?, companion?, grants?, gapMs? }) => WebCrawler', description: 'HTTP 요청, 내장 렌더링, 동승 브라우저를 하나의 엔진으로 묶는다' },
    { name: 'read', type: '(url, { run, signedIn, mode?, extractMode?, signal }) => Promise<PageRead>', description: '한 장을 읽는다. mode="auto"는 봇 차단 시 동승으로 자동 전환한다' },
    { name: 'crawl', type: '(crawler, request, host) => Promise<CrawlReport>', description: '여러 장을 모은다. 허락·로그인·동승 전환을 묶어서 묻는다' },
    { name: 'extractPage / buildPageSnapshot', type: '(source) => Extracted / (html, url) => PageSnapshot', description: 'Defuddle 본문, 포털 구조화(목록·표), [eN] 접근성 스냅샷과 민감 필드 마스킹' },
  ],
  render: (log) => <Console log={log} />,
} satisfies BookPage;
