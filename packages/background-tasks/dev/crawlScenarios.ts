import type { CrawlAnswer, CrawlQuestion } from 'web-crawler';
import { itemOf, tally, until, type Scenario } from './scenarioKit';
import type { AgentReport } from './world/agents';
import { answerCrawl, crawlQuestions, type CrawlResult, type SavedPage } from './world/crawlKinds';
import type { CrawlWorld } from './world/crawlWorld';

// 진짜 web-crawler와 agent-runtime을 올려서 하는 시험. 모델만 흉내다.

export const CRAWL = '웹 모으기 (진짜 web-crawler)';
export const AGENTS = '에이전트 여럿 (진짜 agent-runtime)';
const owner = '대화 1';

const yes = (question: CrawlQuestion): CrawlAnswer => ({ allow: question.sites, always: false });
/** 사용자를 대신해 묻는 대로 답한다. 물은 것을 돌려준다 */
function answering({ tasks }: CrawlWorld, answer: (question: CrawlQuestion) => CrawlAnswer = yes) {
  const heard: CrawlQuestion[] = [];
  const timer = setInterval(() => {
    for (const { itemId, detail } of crawlQuestions(tasks)) {
      heard.push(detail);
      answerCrawl(tasks, itemId, answer(detail));
    }
  }, 10);
  return { heard, stop: () => clearInterval(timer) };
}

export const CRAWL_SCENARIOS: Scenario[] = [
  {
    id: 'crawl-news',
    role: CRAWL,
    title: '사이트를 모으는 동안 사이트마다 하나씩, 여러 사이트는 함께 간다',
    why: '크롤러가 정한 간격을 등록소가 지켜야 합니다. 그래도 다른 사이트까지 기다리면 안 됩니다.',
    setup: '신문 전체(기사 12개)와 설명서 한 폴더를 두 대화가 함께 맡깁니다. 신문에는 503, 429, 404가 섞여 있습니다.',
    async run({ check, crawlWorld }) {
      const world = await crawlWorld({ gapMs: 40 });
      const { tasks, web } = world;
      const user = answering(world);
      const jobs = await Promise.all([
        tasks.submit({ kind: 'web.crawl', input: { urls: [web.news.url('/')], scope: 'site', maxPages: 20, maxDepth: 1 }, owner }),
        tasks.submit({ kind: 'web.crawl', input: { urls: [web.guide.url('/docs/start')], scope: 'section' }, owner: '대화 2' }),
      ]);
      const [news, guide] = await Promise.all(jobs.map(({ id }) => tasks.wait(id)));
      user.stop();
      const result = (await tasks.result(news!.items[0]!.id)) as CrawlResult;
      check('기사를 다 모으고 못 읽은 것은 까닭을 남긴다', result.pages.length === 12 && result.failed.map(({ code }) => code).join() === 'not_found', `${news!.items[0]!.summary}, 빠진 것: ${news!.items[0]!.missing}`);
      const gaps = web.news.visits.filter(({ path }) => path.startsWith('/articles')).map(({ at }, i, all) => (i === 0 ? Infinity : at - all[i - 1]!.at));
      check('한 사이트에는 간격을 지켜 하나씩 간다', Math.min(...gaps) >= 35, `가장 짧은 간격 ${Math.min(...gaps)}ms`);
      const [from, to] = [web.news.visits[0]!.at, web.news.visits.at(-1)!.at];
      check('다른 사이트는 그 사이에 함께 간다', web.guide.visits.some(({ at }) => at > from && at < to) && guide!.status === 'done', `설명서 ${tally(guide!)}`);
      const retried = tasks.list().filter(({ kind }) => kind === 'web.page').flatMap(({ items }) => items).filter(({ attempts }) => attempts > 1);
      check('잠깐의 실패는 등록소가 다시 해서 된다', retried.length === 2 && retried.every(({ status }) => status === 'done'), retried.map(({ label, attempts }) => `${label} ${attempts}번`).join(', '));
    },
  },
  {
    id: 'crawl-asking',
    role: CRAWL,
    title: '허락과 로그인을 기다리는 동안 자리를 내놓는다',
    why: '사용자가 자리에 없으면 답이 몇 시간 뒤에 올 수도 있습니다.',
    setup: '네트워크 자리는 하나뿐입니다. 회원 사이트가 답을 기다리는 동안 다른 대화가 웹을 읽습니다.',
    async run({ check, crawlWorld }) {
      const world = await crawlWorld({ resources: { network: 1, cpu: 1, model: 1 } });
      const { tasks, web, site } = world;
      const job = await tasks.submit({ kind: 'web.crawl', input: { urls: ['/reports/1', '/reports/2', '/public'].map(web.members.url) }, owner });
      await until(() => crawlQuestions(tasks).length === 1);
      const before = web.members.visits.length;
      const other = await tasks.submit({ kind: 'web.read', input: { urls: [site.url('/a/1')] }, owner: '대화 2' });
      check('묻는 동안 다른 대화의 일이 끝난다', (await tasks.wait(other.id)).status === 'done' && before === 0, `허락 전 요청 ${before}번`);
      const user = answering(world);
      const done = await tasks.wait(job.id);
      user.stop();
      check('허락과 로그인을 한 번씩만 묻고 끝까지 읽는다', user.heard.map(({ kind }) => kind).join() === 'consent,login' && done.status === 'done', `${user.heard.map(({ kind }) => kind).join(', ')} → ${done.items[0]!.summary}`);
    },
  },
  {
    id: 'crawl-restart',
    role: CRAWL,
    title: '모으던 도중 앱이 꺼져도 읽은 쪽은 다시 읽지 않는다',
    why: '몇백 쪽을 천천히 읽다 보면 앱을 끄는 일이 생깁니다.',
    setup: '신문을 모으다가 네 쪽쯤 읽었을 때 앱이 갑자기 꺼졌다 켜집니다.',
    async run({ check, crawlWorld }) {
      const world = await crawlWorld({ gapMs: 80 });
      const { web } = world;
      let user = answering(world);
      const job = await world.tasks.submit({ kind: 'web.crawl', input: { urls: [web.news.url('/')], scope: 'site', maxPages: 20, maxDepth: 1 }, owner });
      const finished = () => world.tasks.list().filter(({ kind }) => kind === 'web.page').flatMap(({ items }) => items).filter(({ status }) => status === 'done');
      await until(() => finished().length >= 4, 8_000);
      user.stop();
      const kept = finished().map(({ key }) => new URL(key).pathname);
      const hits = new Map(kept.map((path) => [path, web.news.hits(path)]));
      await world.relaunch('crash');
      user = answering(world);
      const done = await world.tasks.wait(job.id);
      user.stop();
      check('이어서 끝까지 모은다', ((await world.tasks.result(done.items[0]!.id)) as CrawlResult).pages.length === 12, done.items[0]!.summary);
      check('읽어 둔 쪽은 다시 열지 않는다', kept.length >= 4 && kept.every((path) => web.news.hits(path) === hits.get(path)), `꺼지기 전에 ${kept.length}쪽`);
      check('한 번 준 허락은 다시 묻지 않는다', user.heard.length === 0, `${user.heard.length}번 물음`);
    },
  },
  {
    id: 'agents-parallel',
    role: AGENTS,
    title: '메인 둘과 보조 여섯이 웹을 나눠 읽고 답을 모은다',
    why: '이 제품의 핵심 흐름입니다. 메인이 보조에게, 보조가 크롤러에게, 크롤러가 쪽마다 일을 맡깁니다.',
    setup: '모델 자리는 2개뿐입니다. 메인 둘이 보조를 셋씩 두고, 보조마다 다른 곳을 읽습니다.',
    async run({ check, crawlWorld }) {
      const world = await crawlWorld({ gapMs: 30 });
      const { tasks, web } = world;
      const user = answering(world);
      let most = 0;
      let mostModel = 0;
      const watch = setInterval(() => {
        most = Math.max(most, tasks.list().filter(({ kind }) => kind === 'agent.help.research').flatMap(({ items }) => items).filter(({ status }) => status === 'running' || status === 'paused' || status === 'asking').length);
        mostModel = Math.max(mostModel, tasks.seats().find(({ name }) => name === 'model')!.running);
      }, 5);
      const job = await tasks.submit({
        kind: 'agent.research',
        owner,
        input: [
          { name: '시정 조사', prompt: `${web.news.url('/articles/1')} ${web.news.url('/articles/3')} ${web.guide.url('/docs/install')} 을 나눠 조사해라`, run: null },
          { name: '회원 조사', prompt: `${web.members.url('/public')} ${web.members.url('/reports/2')} ${web.news.url('/articles/4')} 을 나눠 조사해라`, run: null },
        ],
      });
      const done = await tasks.wait(job.id);
      clearInterval(watch);
      user.stop();
      const answers = await Promise.all(done.items.map(async ({ id }) => ((await tasks.result(id)) as AgentReport).answer));
      check('메인 둘이 모두 답한다', done.status === 'done', tally(done));
      check('보조 여섯이 찾은 숫자가 제 메인에게만 모인다', ['3억 원', '9억 원', '200MB'].every((fact) => answers[0]!.includes(fact)) && ['1,200명', '57억 원', '12억 원'].every((fact) => answers[1]!.includes(fact)) && !answers[0]!.includes('57억'), answers.join(' | ').replaceAll('\n', ' ').slice(0, 300));
      check('자리가 2개여도 보조 여럿이 함께 진행된다', most >= 4 && mostModel <= 2, `함께 진행 ${most}명, 모델 자리는 많아야 ${mostModel}개`);
      check('같은 사이트를 메인마다 한 번씩만 묻는다', user.heard.filter(({ kind, sites }) => kind === 'consent' && sites.includes(web.news.site)).length === 2, user.heard.map(({ kind, sites }) => `${kind} ${sites.join()}`).join(' / '));
    },
  },
  {
    id: 'agents-stop',
    role: AGENTS,
    title: '메인을 멈추면 크롤러까지 멈춘다',
    why: '멈췄는데 뒤에서 계속 사이트를 두드리면 안 됩니다.',
    setup: '메인 하나가 신문 전체를 모으게 하고, 몇 쪽 읽었을 때 메인만 멈춥니다.',
    async run({ check, crawlWorld }) {
      const world = await crawlWorld({ gapMs: 60 });
      const { tasks, web } = world;
      const user = answering(world);
      const job = await tasks.submit({ kind: 'agent.research', owner, input: [{ name: '신문', prompt: web.news.url('/'), run: null }] });
      await until(() => web.news.visits.filter(({ path }) => path.startsWith('/articles')).length >= 3, 8_000);
      await tasks.stop(job.id);
      user.stop();
      const visits = web.news.visits.length;
      await new Promise((resolve) => setTimeout(resolve, 300));
      const open = tasks.list().filter(({ finishedAt }) => finishedAt === null);
      check('네 단계 아래까지 모두 멈춘다', open.length === 0 && itemOf(tasks.get(job.id), '신문').status === 'stopped', `남은 작업 ${open.length}개, 단계 ${tasks.list().length}개`);
      check('멈춘 뒤로 사이트에 가지 않는다', web.news.visits.length === visits, `멈춘 뒤 ${web.news.visits.length - visits}번`);
    },
  },
  {
    id: 'agents-refused',
    role: AGENTS,
    title: '한 보조가 막혀도 나머지로 답한다',
    why: '사용자가 한 사이트를 거절하거나 사이트가 막을 수 있습니다. 전체가 실패하면 안 되고, 빠진 것을 숨겨도 안 됩니다.',
    setup: '보조 셋 가운데 하나는 거절당하고 하나는 막힌 사이트를 받습니다.',
    async run({ check, crawlWorld }) {
      const world = await crawlWorld();
      const { tasks, web } = world;
      const user = answering(world, (question) => ({ allow: question.sites.filter((site) => site !== web.guide.site), always: false }));
      const job = await tasks.submit({ kind: 'agent.research', owner, input: [{ name: '조사', prompt: `${web.news.url('/articles/1')} ${web.guide.url('/docs/use')} ${web.wall.url('/x')}`, run: null }] });
      const done = await tasks.wait(job.id);
      user.stop();
      const { answer } = (await tasks.result(done.items[0]!.id)) as AgentReport;
      check('된 것으로 답하고 막힌 까닭을 함께 적는다', answer.includes('3억 원') && answer.includes('허락을 받지 못했습니다') && answer.includes('읽기를 막았습니다'), answer.replaceAll('\n', ' '));
      check('거절한 사이트에는 가지 않는다', web.guide.visits.length === 0, `${web.guide.visits.length}번`);
      const pages = tasks.list().filter(({ kind }) => kind === 'web.page').flatMap(({ items }) => items).filter(({ status }) => status === 'done');
      check('읽은 원문이 근거로 남는다', ((await tasks.result(pages[0]!.id)) as SavedPage).markdown.includes('버스 요금 예산은 3억 원이다.'), pages[0]?.summary);
    },
  },
];
