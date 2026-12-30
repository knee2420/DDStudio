import type { CrawlAnswer, CrawlMode, CrawlScope, ExtractMode } from 'web-crawler';
import type { TeamPresetId, TeamResult, TeamView } from './consoleTypes';
import type { AgentReport } from './world/agents';
import { answerCrawl, crawlQuestions, type SavedPage } from './world/crawlKinds';
import { openCrawlWorld, type CrawlWorld } from './world/crawlWorld';

const GOING = ['running', 'paused', 'asking', 'retrying'];

/** 진짜 크롤러와 에이전트를 함께 돌리는 콘솔 */
export function createTeamConsole() {
  let opening: Promise<CrawlWorld> | undefined;
  let command = '';
  let most = 0;
  let turn = 0;
  const world = () => (opening ??= openCrawlWorld({ electron: true, gapMs: 400, webAnswerMs: 100, resources: { network: 6, cpu: 2, model: 4 }, agentCommand: command || undefined }));
  /** 함께 진행하는 에이전트의 수. 자리를 내놓고 기다리는 것도 센다 */
  const count = ({ tasks }: CrawlWorld) => tasks.list().filter(({ kind }) => kind.startsWith('agent.') && kind.endsWith('research')).flatMap(({ items }) => items).filter(({ status }) => GOING.includes(status)).length;
  const watch = (w: CrawlWorld) => w.tasks.onChange(() => void (most = Math.max(most, count(w))));

  async function view(): Promise<TeamView> {
    const w = await world();
    const { electron, chrome } = await w.electron!.versions();
    return {
      engine: `Electron ${electron} · Chromium ${chrome}`,
      command,
      jobs: w.tasks.list(),
      seats: w.tasks.seats(),
      questions: crawlQuestions(w.tasks).map(({ itemId, detail }) => ({ itemId, detail })),
      together: { now: count(w), most },
    };
  }
  async function dispose() {
    const last = opening;
    opening = undefined;
    most = 0;
    await (await last)?.close();
  }

  return {
    dispose,
    handlers: {
      team: view,
      async teamStart({ id }: { id: TeamPresetId }) {
        const w = await world();
        const { news, guide, members } = w.web;
        if (most === 0) watch(w);
        const owner = `대화 ${(turn += 1)}`;
        const ask = (urls: string[], what: string) => `다음 주소를 보조 ${urls.length}명에게 하나씩 나눠 맡겨라. ${what}\n${urls.join('\n')}`;
        if (id === 'crawl') await w.tasks.submit({ kind: 'web.crawl', title: '신문 모으기', owner, input: { urls: [news.url('/')], scope: 'site', maxPages: 20, maxDepth: 1 } });
        else if (id === 'news') await w.tasks.submit({ kind: 'agent.research', title: '신문 조사', owner, input: [{ name: '신문 조사', prompt: ask([news.url('/')], '사이트 전체에서 기사를 20쪽까지 모아 기사마다 예산을 찾게 하라.'), run: null }] });
        else
          await w.tasks.submit({
            kind: 'agent.research',
            title: '메인 둘이 웹 조사',
            owner,
            input: [
              { name: '시정 조사', prompt: ask([news.url('/articles/1'), news.url('/articles/3'), guide.url('/docs/install')], '페이지마다 나오는 숫자(예산, 용량)를 찾게 하라.'), run: null },
              { name: '회원 조사', prompt: ask([members.url('/public'), members.url('/reports/2'), news.url('/articles/4')], '페이지마다 나오는 숫자(회원 수, 매출, 예산)를 찾게 하라.'), run: null },
            ],
          });
        return view();
      },
      async teamCrawlUrl({ url, scope = 'page', mode = 'auto', extractMode = 'auto' }: { url: string; scope?: CrawlScope; mode?: CrawlMode; extractMode?: ExtractMode }) {
        const w = await world();
        if (most === 0) watch(w);
        const owner = `대화 ${(turn += 1)}`;
        await w.tasks.submit({
          kind: 'web.crawl',
          title: `직접 읽기: ${url}`,
          owner,
          input: { urls: [url], scope, maxPages: 10, maxDepth: 1, mode, extractMode },
        });
        return view();
      },
      async teamAnswer({ itemId, answer }: { itemId: string; answer: CrawlAnswer }) {
        answerCrawl((await world()).tasks, itemId, answer);
        return view();
      },
      async teamSignIn({ itemId, autofill = false }: { itemId: string; autofill?: boolean }) {
        const w = await world();
        const asked = crawlQuestions(w.tasks).find((one) => one.itemId === itemId)?.detail;
        if (asked?.kind === 'login') await w.electron!.openSignIn(asked.url, { autofill });
        return view();
      },
      async teamStop({ id }: { id: string }) {
        void (await world()).tasks.stop(id);
        return view();
      },
      async teamCrash() {
        const w = await world();
        await w.relaunch('crash');
        watch(w);
        return view();
      },
      async teamCommand({ value }: { value: string }) {
        command = value.trim();
        (await world()).useAgent(command || undefined);
        return view();
      },
      async teamReset() {
        command = '';
        await dispose();
        return view();
      },
      async teamResult({ id }: { id: string }): Promise<TeamResult> {
        const result = (await (await world()).tasks.result(id)) as SavedPage | AgentReport;
        return 'html' in result ? { kind: 'page', url: result.url, title: result.title, html: result.html } : { kind: 'answer', ...result };
      },
    },
  };
}
