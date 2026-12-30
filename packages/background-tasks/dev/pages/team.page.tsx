import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { DEFAULT_PROVIDERS, RendererView } from 'renderer/react';
import { useMemo, useRef, useState } from 'react';
import type { CrawlMode, CrawlScope, ExtractMode } from 'web-crawler';
import type { ItemView } from '../../src/index';
import { api, usePoll } from '../api';
import { CrawlQuestionCard } from '../components/CrawlQuestionCard';
import { JobCard, type Act } from '../components/JobCard';
import { TEAM_PRESETS, type TeamResult, type TeamView } from '../consoleTypes';
import '../dev.css';

const SEAT_NAMES: Record<string, string> = { network: '네트워크', cpu: 'CPU', model: '모델' };

function Team({ log }: { log: (message: string) => void }) {
  const [view, setView] = usePoll<TeamView>('team', 200);
  const [look, setLook] = useState('상황을 하나 고르면 바로 맡깁니다.');
  const [error, setError] = useState<string | null>(null);
  const [command, setCommand] = useState('agy acp --stdio');
  const [realUrl, setRealUrl] = useState('');
  const [scope, setScope] = useState<CrawlScope>('page');
  const [mode, setMode] = useState<CrawlMode>('auto');
  const [extractMode, setExtractMode] = useState<ExtractMode>('auto');
  const [open, setOpen] = useState<TeamResult | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const run = (label: string, method: string, input: unknown = {}) => {
    setError(null);
    return api<TeamView>(method, input).then(
      (next) => (setView(next), log(label)),
      (e: Error) => (setError(e.message), log(`${label}: ${e.message}`)),
    );
  };
  const act: Act = (label, method, input) => void run(label, method, input);
  const show = (item: ItemView) =>
    void api<TeamResult>('teamResult', { id: item.id }).then(
      (next) => {
        setOpen(next);
        requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
      },
      (e: Error) => setError(e.message),
    );
  const source = useMemo(() => (open?.kind === 'page' ? { id: open.url, name: `${open.title}.html`, mime: 'text/html', url: open.url, bytes: new TextEncoder().encode(open.html) } : null), [open]);
  if (!view) return <p>Electron을 띄우는 중…</p>;
  const asker = (itemId: string) => view.jobs.find(({ items }) => items.some(({ id }) => id === itemId))?.title ?? '웹 모으기';
  return (
    <>
      <div className="db-row">
        {TEAM_PRESETS.map(({ id, title, look: text }) => (
          <Button key={id} size="sm" variant="outline" onClick={() => (setLook(`볼 것: ${text}`), setOpen(null), void run(`맡김: ${title}`, 'teamStart', { id }))}>{title}</Button>
        ))}
        <Button size="sm" variant="outline" onClick={() => void run('앱이 갑자기 꺼졌다 켜짐', 'teamCrash')}>앱이 갑자기 꺼짐</Button>
        <Button size="sm" variant="ghost" onClick={() => (setOpen(null), void run('처음부터', 'teamReset'))}>처음부터</Button>
      </div>
      <p className="db-description">{look}</p>
      <form className="bt-command" onSubmit={(event) => (event.preventDefault(), void run(view.command ? '흉내로 바꿈' : `진짜 에이전트로 바꿈: ${command}`, 'teamCommand', { value: view.command ? '' : command }))}>
        <Input aria-label="진짜 에이전트 명령" value={command} disabled={view.command !== ''} onChange={(event) => setCommand(event.target.value)} />
        <Button size="sm" variant="outline" type="submit">{view.command ? '흉내로 바꾸기' : '진짜 에이전트로 바꾸기'}</Button>
      </form>
      <form className="db-row" onSubmit={(event) => (event.preventDefault(), setOpen(null), void run(`실제 주소 읽기: ${realUrl}`, 'teamCrawlUrl', { url: realUrl, scope, mode, extractMode }))}>
        <Input aria-label="직접 읽을 웹 주소" placeholder="https:// 실제 웹 주소를 백그라운드 작업으로 직접 읽기" value={realUrl} onChange={(event) => setRealUrl(event.target.value)} />
        <select aria-label="직접 읽기 범위" value={scope} onChange={(event) => setScope(event.target.value as CrawlScope)}>
          <option value="page">이 주소만</option>
          <option value="section">이 폴더 아래</option>
          <option value="site">사이트 전체</option>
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
        <Button size="sm" variant="primary" type="submit" disabled={!realUrl.trim()}>직접 읽기</Button>
      </form>
      <p data-testid="agent">{view.command ? `지금은 진짜 에이전트(${view.command})가 합니다. 내 계정의 사용량을 씁니다.` : '지금은 모델 흉내가 합니다. 정해진 순서로 도구를 부릅니다.'}</p>
      {error && <p role="alert">{error}</p>}
      <div className="bt-cards">
        <div className="db-pane bt-pane"><strong>함께 진행하는 에이전트</strong><p data-testid="together">지금 {view.together.now} · 가장 많을 때 {view.together.most}</p></div>
        {view.seats.map((seat) => (
          <div key={seat.name} className="db-pane bt-pane">
            <strong>{SEAT_NAMES[seat.name] ?? seat.name.split('//').at(-1)}</strong>
            <p>{seat.running} / {seat.limit} 씀{seat.waiting > 0 && ` · 줄 ${seat.waiting}`}{seat.coolingUntil !== null && ' · 쉬는 중'}</p>
          </div>
        ))}
      </div>
      {view.questions.map(({ itemId, detail }) => (
        <CrawlQuestionCard key={itemId + detail.kind + detail.sites.join()} who={asker(itemId)} question={detail} onAnswer={(answer) => void run(answer.allow.length > 0 ? `허락: ${answer.allow.join(', ')}` : '거절', 'teamAnswer', { itemId, answer })} onSignIn={() => run('로그인 창이 닫힘', 'teamSignIn', { itemId })} />
      ))}
      <div ref={resultRef}>
        {source && (
          <div className="bt-viewer">
            <RendererView providers={DEFAULT_PROVIDERS} source={source} onOpenLink={(url) => log(`링크: ${url}`)} onCite={({ quote }) => log(`인용: ${quote}`)} />
          </div>
        )}
        {open?.kind === 'answer' && (
          <section className="bt-section" aria-label="에이전트의 답">
            <div className="db-row">
              <h3>{open.name}의 답</h3>
              <Button size="xs" variant="ghost" onClick={() => setOpen(null)}>닫기</Button>
            </div>
            <p>부른 도구: {open.steps.join(' → ') || '없음'}</p>
            <pre className="db-pre bt-output">{open.answer}</pre>
          </section>
        )}
      </div>
      {view.jobs.filter((job) => !job.parent).map((job) => <JobCard key={job.id} job={job} jobs={view.jobs} act={act} stop="teamStop" onOpen={show} />)}
      <p className="db-description">{view.engine}</p>
    </>
  );
}

export default {
  group: '써 보기',
  order: 20,
  title: '에이전트와 웹',
  badge: '진짜 크롤러',
  exportPath: 'background-tasks',
  description: '메인이 보조에게, 보조가 크롤러에게 일을 맡깁니다. web-crawler, agent-runtime, Electron은 진짜이고 사이트는 지어낸 것입니다. 모델은 흉내로 시작하며 진짜 에이전트로 바꿀 수 있습니다.',
  spec: [
    { name: 'group.gapMs', type: 'number | (group) => number', description: '같은 묶음을 다시 시작하기까지 둘 간격. 사이트가 정한 값을 그대로 따른다' },
    { name: 'ctx.ask', type: '(question, detail?) => Promise<unknown>', description: 'detail은 화면이 답 단추를 그릴 때 쓴다' },
    { name: 'ctx.submit', type: '({ as, ... }) => Promise<JobView>', description: '딸린 일을 맡긴다. as를 주면 앱을 다시 켠 뒤에도 같은 일로 이어진다' },
  ],
  render: (log) => <Team log={log} />,
} satisfies BookPage;
