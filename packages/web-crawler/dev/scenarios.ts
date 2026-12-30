import { createHash } from 'node:crypto';
import { createConnection } from 'node:net';
import {
  buildPageSnapshot,
  createCompanionGuard,
  extractPage,
  memoryGrants,
  type BrowserCompanion,
  type CompanionAction,
  type CompanionTab,
  type PageRead,
} from '../src/index';
import { createCompanionBridge } from '../src/node';
import { failure, tally, type Scenario } from './scenarioKit';

// 스토리북의 「시나리오 시험」과 test/*.test.ts가 이 목록을 함께 쓴다.

const CONSENT = '허락';
const RULES = '사이트의 규칙';
const FIND = '여러 장 찾기';
const READ = '한 장 읽기';
const LOGIN = '로그인이 필요한 곳';
const SAFE = '안전';
const COMPANION = '동승 브라우저 · 보안 가드';
const REAL = '앱에 든 브라우저 (진짜 Electron)';

const markdown = (page: PageRead | undefined) => (page?.content.kind === 'text' ? page.content.markdown : '');
const always = (site: string, signedIn = false) => ({ site, run: null, signedIn, grantedAt: 0 });
const paths = (urls: string[]) => urls.map((url) => new URL(url).pathname + new URL(url).search).join(' ');

export const SCENARIOS: Scenario[] = [
  {
    id: 'consent-first',
    role: CONSENT,
    title: '허락하기 전에는 요청을 하나도 보내지 않는다',
    why: '에이전트가 마음대로 사이트를 뒤지면 안 됩니다. 어디를 몇 쪽까지 읽을지 사용자가 먼저 정합니다.',
    setup: '두 사이트를 맡기고 하나만 허락합니다.',
    async run({ check, lab }) {
      const { web, crawl } = await lab();
      let before = -1;
      const result = await crawl({ urls: [web.news.url('/articles/1'), web.guide.url('/docs/use')] }, (question) => {
        before = web.news.visits.length + web.guide.visits.length;
        return { allow: [question.sites[0]!, 'evil.example'], always: false };
      });
      check('묻는 순간까지 두 사이트에 간 요청이 없다', before === 0, `${before}번`);
      check('한 번에 모아서 묻는다', result.questions.length === 1 && result.questions[0]!.sites.length === 2, `${result.questions.length}번, 사이트 ${result.questions[0]?.sites.length}곳`);
      check('허락하지 않은 사이트에는 robots.txt도 열지 않는다', web.guide.visits.length === 0, `${web.guide.visits.length}번`);
      check('허락한 쪽만 읽는다', tally(result.pages) === '읽음 1 · needs_consent 1', tally(result.pages));
    },
  },
  {
    id: 'consent-scope',
    role: CONSENT,
    title: '이번만 준 허락은 다음 일에 쓰지 못한다',
    why: '한 번 허락했다고 앞으로도 계속 읽어도 되는 것은 아닙니다.',
    setup: '같은 사이트를 이번만, 다음에는 「앞으로도」로 허락한 뒤 거둡니다.',
    async run({ check, lab }) {
      const { web, crawl, crawler, read } = await lab();
      const input = { urls: [web.news.url('/articles/1')] };
      const first = await crawl(input);
      const second = await crawl(input, ({ sites }) => ({ allow: sites, always: true }));
      const third = await crawl(input);
      check('이번만 허락하면 다음에 또 묻고, 앞으로도라고 하면 묻지 않는다', [first, second, third].map(({ questions }) => questions.length).join() === '1,1,0', [first, second, third].map(({ questions }) => `${questions.length}번`).join(', '));
      check('그냥 읽는 허락으로 내 계정을 쓰지 못한다', (await failure(read(web.news.url('/articles/1'), true))) === 'needs_login', await failure(read(web.news.url('/articles/1'), true)));
      await crawler.grants.remove(web.news.site);
      check('거두면 바로 읽지 못한다', (await failure(read(web.news.url('/articles/1')))) === 'needs_consent', await failure(read(web.news.url('/articles/1'))));
    },
  },
  {
    id: 'consent-moved',
    role: CONSENT,
    title: '다른 사이트로 옮겨 가면 다시 묻는다',
    why: '짧은 주소나 옛 주소는 허락받지 않은 사이트로 보낼 수 있습니다.',
    setup: '옛 사이트의 주소가 신문으로 옮겨 보냅니다. 한 번은 허락하고 한 번은 거절합니다.',
    async run({ check, lab }) {
      const { web, crawl } = await lab();
      const input = { urls: [web.old.url('/moved')] };
      const refused = await crawl(input, (question) => ({ allow: question.kind === 'consent' && question.moved ? [] : question.sites, always: false }));
      check('거절하면 옮겨 간 곳을 열지 않는다', web.news.visits.length === 0 && tally(refused.pages) === '읽음 0 · needs_consent 1', `${tally(refused.pages)}, 신문에 ${web.news.visits.length}번`);
      const allowed = await crawl(input);
      check('허락하면 이어서 읽는다', allowed.read[0]?.title === '버스 요금, 이렇게 바뀐다', allowed.read[0]?.title);
    },
  },
  {
    id: 'robots',
    role: RULES,
    title: 'robots.txt가 막은 곳은 읽지 않는다',
    why: '사이트가 자동으로 읽지 말라고 적어 두었으면 따릅니다. 필요하면 사용자가 웹 보기에서 직접 엽니다.',
    setup: '설명서 사이트는 /drafts/를 막고 간격을 0.1초로 적었습니다.',
    async run({ check, lab }) {
      const { web, crawl, crawler } = await lab({ gapMs: 10 });
      const { pages } = await crawl({ urls: ['/drafts/secret', '/docs/use', '/docs/install'].map(web.guide.url) });
      check('막은 쪽은 열지 않고 까닭을 남긴다', web.guide.hits('/drafts/secret') === 0 && tally(pages) === '읽음 2 · robots_denied 1', tally(pages));
      const [a, b] = web.guide.visits.filter(({ path }) => path.startsWith('/docs'));
      check('사이트가 적은 간격이 더 길면 그만큼 쉰다', crawler.gapMs(web.guide.site) === 100 && b!.at - a!.at >= 95, `간격 ${crawler.gapMs(web.guide.site)}ms, 실제 ${b!.at - a!.at}ms`);
      check('우리가 누구인지 밝힌다', web.guide.visits.every(({ userAgent }) => userAgent.includes('DDStudio/')), web.guide.visits[0]?.userAgent);
    },
  },
  {
    id: 'robots-broken',
    role: RULES,
    title: '규칙을 확인할 수 없으면 읽지 않는다',
    why: '사이트가 아파서 규칙을 못 주는 것은 읽어도 된다는 뜻이 아닙니다.',
    setup: 'robots.txt가 503으로 답하다가 나아집니다.',
    async run({ check, lab }) {
      const { web, read, crawler } = await lab();
      await crawler.grants.add(always(web.news.site));
      web.news.set('/robots.txt', { status: 503 });
      check('읽지 않고 잠깐의 실패로 알린다', (await failure(read(web.news.url('/articles/1')))) === 'server' && web.news.hits('/articles/1') === 0, `기사에 ${web.news.hits('/articles/1')}번`);
      web.news.set('/robots.txt', { status: 404 });
      check('규칙이 없다고 답하면 읽는다', (await failure(read(web.news.url('/articles/1')))) === '읽음', await failure(read(web.news.url('/articles/1'))));
    },
  },
  {
    id: 'notices',
    role: RULES,
    title: '페이지에 적힌 부탁을 함께 넘긴다',
    why: 'AI에 쓰지 말라는 표시를 지울지 따를지는 쓰는 쪽이 정해야 합니다. 못 보고 지나치면 안 됩니다.',
    setup: '머리글에 noai, noarchive가 적힌 글입니다.',
    async run({ check, lab }) {
      const { web, read, crawler } = await lab();
      await crawler.grants.add(always(web.guide.site));
      const { notices } = await read(web.guide.url('/docs/no-ai'));
      check('부탁을 결과에 적는다', notices.join() === 'no_ai,no_archive', notices.join(', '));
    },
  },
  {
    id: 'sitemap',
    role: FIND,
    title: '사이트 지도에서 기사를 찾아 모은다',
    why: '주소 하나만 주고 「이 신문의 기사를 모아 줘」라고 할 때입니다.',
    setup: '지도는 두 겹이고 압축되어 있습니다. 기사 12개 가운데 하나는 없고, 둘은 처음 한 번 실패합니다.',
    async run({ check, lab }) {
      const { web, crawl } = await lab();
      const { pages, read } = await crawl({ urls: [web.news.url('/')], scope: 'site', maxPages: 20, maxDepth: 1 });
      check('첫 쪽과 기사 11개를 읽고, 없는 기사는 까닭을 남긴다', tally(pages) === '읽음 12 · not_found 1', tally(pages));
      const order = web.news.visits.filter(({ path }) => path.startsWith('/articles')).slice(0, 2).map(({ path }) => path);
      check('새로 고친 것부터 읽는다', order.join() === '/articles/12,/articles/11', order.join(', '));
      check('막힌 곳과 그림, 담기 링크는 따라가지 않는다', web.news.visits.every(({ path }) => !/admin|photo|cart|logout/.test(path)), `모두 ${web.news.visits.length}번 요청`);
      check('본문에 기사의 숫자가 그대로 있다', read.some((page) => markdown(page).includes('버스 요금 예산은 3억 원이다.')), markdown(read.find(({ url }) => url.endsWith('/articles/1'))).slice(0, 60));
    },
  },
  {
    id: 'links',
    role: FIND,
    title: '지도가 없으면 링크를 따라간다',
    why: '작은 설명서 사이트에는 지도가 없는 일이 많습니다.',
    setup: '설명서의 한 폴더 아래만, 두 번까지 타고 들어갑니다. 끝없이 이어지는 달력도 걸려 있습니다.',
    async run({ check, lab }) {
      const { web, crawl } = await lab();
      const folder = await crawl({ urls: [web.guide.url('/docs/start')], scope: 'section', maxPages: 30, maxDepth: 2 });
      const read = paths(folder.pages.map(({ url }) => url));
      check('그 폴더 아래만 두 번까지 읽는다', read.split(' ').sort().join(' ') === '/docs/deep /docs/install /docs/news /docs/old.pdf /docs/start /docs/use', read);
      check('PDF는 파일로 받는다', folder.read.some(({ content }) => content.kind === 'file' && content.mime === 'application/pdf'), folder.read.filter(({ content }) => content.kind === 'file').length);
      check('같은 쪽을 두 번 읽지 않는다', web.guide.hits('/docs/start') === 1, `${web.guide.hits('/docs/start')}번`);
      const whole = await crawl({ urls: [web.guide.url('/docs/start')], scope: 'site', maxPages: 9, maxDepth: 50 });
      check('끝없는 달력에 빠져도 정한 장수에서 멈추고 남은 것을 알린다', whole.pages.length === 9 && whole.left > 0, `${whole.pages.length}쪽, 남은 것 ${whole.left}개`);
    },
  },
  {
    id: 'read-clean',
    role: READ,
    title: '본문만 남기고 스크립트는 지운다',
    why: '에이전트와 화면에 넘길 글입니다. 광고와 메뉴가 섞이면 근거를 잘못 짚습니다.',
    setup: '메뉴, 광고, 스크립트가 든 기사와, 옛 한글(EUC-KR)로 적은 페이지입니다.',
    async run({ check, lab }) {
      const { web, read, crawler } = await lab();
      await crawler.grants.add(always(web.news.site));
      await crawler.grants.add(always(web.guide.site));
      const page = await read(web.news.url('/articles/3'));
      const html = page.content.kind === 'text' ? page.content.html : '';
      check('광고와 메뉴가 없다', !/특가|로그아웃/.test(markdown(page)), markdown(page).slice(0, 40));
      check('화면용 HTML에 돌 수 있는 것이 없다', html.length > 0 && !/<script|<style|on\w+=|javascript:/i.test(html), `${html.length}자`);
      check('쓴 사람과 날짜를 찾는다', page.author === '김시험' && page.published === '2026-11-03T09:00:00Z', `${page.author}, ${page.published}`);
      const old = await read(web.guide.url('/docs/korean'));
      check('옛 한글도 깨지지 않는다', `${old.title} ${markdown(old)}`.includes('가나'), markdown(old).slice(0, 20) || old.title);
    },
  },
  {
    id: 'read-failures',
    role: READ,
    title: '왜 못 읽었는지 가려서 알린다',
    why: '까닭에 따라 다음에 할 일이 다릅니다. 기다리거나, 로그인하거나, 직접 열거나, 버립니다.',
    setup: '기다리라는 쪽, 너무 큰 쪽, 계속 옮겨 보내는 쪽, 사람인지 묻는 쪽입니다.',
    async run({ check, lab }) {
      const { web, read, crawler } = await lab({ maxBytes: 100_000 });
      for (const site of [web.news, web.guide, web.old, web.wall]) await crawler.grants.add(always(site.site));
      const busy = await read(web.news.url('/articles/5')).catch((error: { code: string; temporary: boolean; retryAfterMs: number }) => error);
      check('기다리라는 시간을 그대로 넘긴다', 'retryAfterMs' in busy && busy.code === 'rate_limited' && busy.temporary && busy.retryAfterMs === 1_000, 'retryAfterMs' in busy ? `${busy.code}, ${busy.retryAfterMs}ms` : '읽음');
      const codes = await Promise.all([web.guide.url('/huge'), web.old.url('/loop'), web.wall.url('/x')].map((url) => failure(read(url))));
      check('너무 큰 것, 맴도는 것, 막힌 것을 가린다', codes.join() === 'too_large,server,blocked', codes.join(', '));
      check('막은 사이트를 다시 두드리지 않는다', web.wall.hits('/x') === 1, `${web.wall.hits('/x')}번`);
    },
  },
  {
    id: 'login',
    role: LOGIN,
    title: '로그인은 끝에 한 번만 묻고 이어서 읽는다',
    why: '보고서 셋이 막혔다고 세 번 묻거나, 답을 기다리느라 나머지까지 멈추면 안 됩니다.',
    setup: '회원 사이트의 보고서 셋과 누구나 보는 글 하나입니다.',
    async run({ check, lab }) {
      const { web, crawl } = await lab();
      let openWhenAsked = 0;
      const result = await crawl({ urls: ['/reports/1', '/reports/2', '/reports/3', '/public'].map(web.members.url) }, (question) => {
        if (question.kind === 'login') openWhenAsked = web.members.hits('/public');
        return { allow: question.sites, always: false };
      });
      const logins = result.questions.filter((question) => question.kind === 'login');
      check('열 수 있는 것을 다 읽은 뒤 한 번만 묻는다', logins.length === 1 && openWhenAsked === 1, `로그인 물음 ${logins.length}번`);
      check('로그인하면 막혔던 것만 다시 읽는다', tally(result.pages) === '읽음 4' && web.members.hits('/public') === 1, `${tally(result.pages)}, 누구나 보는 글 ${web.members.hits('/public')}번`);
      check('내 계정으로 읽은 것을 표시한다', result.read.filter(({ signedIn }) => signedIn).length === 3, `${result.read.filter(({ signedIn }) => signedIn).length}쪽`);
      check('로그아웃 링크를 누르지 않는다', web.members.hits('/logout') === 0, `${web.members.hits('/logout')}번`);
    },
  },
  {
    id: 'login-refused',
    role: LOGIN,
    title: '로그인을 거절하면 나머지만 남긴다',
    why: '사용자가 자기 계정을 쓰기 싫을 수 있습니다.',
    setup: '보고서 하나와 누구나 보는 글, 프리미엄 글을 맡기고 로그인을 거절합니다. 그 뒤 로그인하고 프리미엄 글을 읽습니다.',
    async run({ check, lab }) {
      const { web, crawl, crawler, read } = await lab();
      const { pages } = await crawl({ urls: ['/reports/1', '/public', '/premium'].map(web.members.url) }, (question) => ({ allow: question.kind === 'login' ? [] : question.sites, always: false }));
      check('읽을 수 있는 것은 남고 나머지는 까닭이 남는다', tally(pages) === '읽음 1 · needs_login 2', tally(pages));
      check('계정을 쓴 요청이 없다', web.members.visits.every(({ signedIn }) => !signedIn), `${web.members.visits.length}번 가운데 0번`);
      await crawler.grants.add(always(web.members.site, true));
      check('로그인해도 돈을 더 내야 하는 글은 그렇다고 알린다', (await failure(read(web.members.url('/premium'), true))) === 'paywall', await failure(read(web.members.url('/premium'), true)));
    },
  },
  {
    id: 'inside',
    role: SAFE,
    title: '내 컴퓨터와 회사 안쪽은 읽지 못한다',
    why: '웹 페이지가 에이전트를 시켜 공유기나 사내 서버를 엿보게 할 수 있습니다.',
    setup: '안쪽 주소를 바로 주거나, 다른 사이트가 안쪽으로 옮겨 보냅니다. 허락은 이미 있습니다.',
    async run({ check, lab }) {
      const { web, read, crawler } = await lab();
      for (const site of [web.old.site, web.inside.site, 'localhost', '[::1]', '169.254.169.254']) await crawler.grants.add(always(site));
      const codes = await Promise.all([web.inside.url('/secret'), web.old.url('/spy'), 'http://localhost/', 'http://[::1]/', 'http://169.254.169.254/latest'].map((url) => failure(read(url))));
      check('어느 길로 가도 막힌다', codes.every((code) => code === 'inside_address'), codes.join(', '));
      check('안쪽 서버에 닿은 요청이 없다', web.inside.visits.length === 0, `${web.inside.visits.length}번`);
      const wrong = await Promise.all(['file:///C:/x', 'http://me:pw@example.com/', '그냥 글'].map((url) => failure(read(url))));
      check('웹 주소가 아닌 것은 거절한다', wrong.every((code) => code === 'bad_address'), wrong.join(', '));
    },
  },
  {
    id: 'electron-draw',
    role: REAL,
    electron: true,
    title: '스크립트로만 그리는 페이지를 읽는다',
    why: '요즘 사이트는 받은 글이 비어 있고 화면에서 그려집니다. 따로 설치하지 않고 앱에 든 크로미움으로 그립니다.',
    setup: '빈 틀만 주는 앱 페이지와, 스크립트로 다른 사이트에 보내는 페이지입니다. 앱 페이지는 사내 서버도 몰래 부릅니다.',
    async run({ check, lab }) {
      const { web, read, crawler } = await lab();
      await crawler.grants.add(always(web.app.site));
      const page = await read(web.app.url('/'));
      check('그린 뒤의 본문을 읽는다', page.via === 'browser' && markdown(page).includes('이용자는 8,400명이다.'), `${page.via}, ${markdown(page).slice(0, 40)}`);
      check('페이지가 부른 사내 주소는 막힌다', web.inside.visits.length === 0, `${web.inside.visits.length}번`);
      const jumped = await failure(read(web.app.url('/jump')));
      check('허락 없는 사이트로 보내면 가지 않는다', jumped === 'needs_consent' && web.guide.visits.length === 0, `${jumped}, 설명서에 ${web.guide.visits.length}번`);
    },
  },
  {
    id: 'electron-login',
    role: REAL,
    electron: true,
    title: '앱의 로그인 창에서 로그인한 뒤 읽는다',
    why: '비밀번호는 사이트로만 갑니다. 앱은 로그인된 창의 쿠키로 읽을 뿐입니다.',
    setup: '진짜 Electron의 로그인 창에 시험용 아이디를 넣습니다. 끝나면 로그인을 지웁니다.',
    async run({ check, lab }) {
      const { web, read, crawler, electron } = await lab({ grants: memoryGrants() });
      await crawler.grants.add(always(web.members.site, true));
      const url = web.members.url('/reports/2');
      check('로그인 전에는 막힌다', (await failure(read(url, true))) === 'needs_login', await failure(read(url, true)));
      await electron.openSignIn(web.members.url('/login'), { autofill: true });
      const page = await read(url, true);
      check('로그인하면 읽는다', markdown(page).includes('매출은 57억 원이다.'), markdown(page).slice(0, 40));
      check('내 계정을 쓰지 않는 읽기에는 로그인이 섞이지 않는다', (await failure(read(url))) === 'needs_login', await failure(read(url)));
      await electron.signOut();
      check('지우면 다시 막힌다', (await failure(read(url, true))) === 'needs_login', await failure(read(url, true)));
    },
  },
  {
    id: 'electron-bare',
    role: REAL,
    electron: true,
    title: '앱의 요청도 같은 규칙을 지킨다',
    why: '사용자의 컴퓨터에는 파이썬도 Node도 없을 수 있습니다. 앱이 실제로 쓰는 길이 시험용 길과 다르면 안 됩니다.',
    setup: 'Electron의 요청으로 신문을 모으고, 안쪽 주소와 큰 파일을 열어 봅니다.',
    async run({ check, lab }) {
      const { web, crawl, read, crawler } = await lab({ maxBytes: 100_000 });
      const { pages } = await crawl({ urls: [web.news.url('/')], scope: 'site', maxPages: 20, maxDepth: 1 });
      check('지도에서 찾아 똑같이 모은다', tally(pages) === '읽음 12 · not_found 1', tally(pages));
      for (const site of [web.old, web.inside, web.guide]) await crawler.grants.add(always(site.site));
      const codes = await Promise.all([web.inside.url('/secret'), web.old.url('/spy'), 'http://localhost/', web.guide.url('/huge')].map((url) => failure(read(url))));
      check('안쪽 주소와 큰 파일을 막는다', codes.join() === 'inside_address,inside_address,needs_consent,too_large' && web.inside.visits.length === 0, codes.join(', '));
    },
  },
  {
    id: 'structured-portal',
    role: READ,
    title: '포털 검색 결과 카드·비교 표·페이지네이션을 구조화 추출한다',
    why: '기사 추출기만으로는 검색 결과 목록이나 요금 비교 표의 구조가 무너집니다.',
    setup: '시험 포털의 검색 결과 페이지(결과 카드 3건, 비교 표 1개, 다음 페이지 링크)를 structured 모드로 읽습니다.',
    async run({ check, lab }) {
      const { web, read, crawler } = await lab();
      await crawler.grants.add(always(web.portal.site));
      const page = await read(web.portal.url('/search?q=cloud'), false, { extractMode: 'structured' });
      const items = page.structured?.items ?? [];
      const tables = page.structured?.tables ?? [];
      check('검색 결과 카드 3건을 구조화 항목으로 꺼낸다', items.length >= 3 && items.some((item) => item.title.includes('알파 클라우드')), `${items.length}건`);
      check('비교 표의 헤더와 행을 손실 없이 꺼낸다', tables.length >= 1 && tables[0]!.headers.includes('월 요금') && tables[0]!.rows.length === 3, `표 ${tables.length}개, 행 ${tables[0]?.rows.length ?? 0}개`);
      check('다음 페이지 링크를 식별한다', Boolean(page.structured?.pagination.some((p) => p.url.includes('page=2'))), page.structured?.pagination.map((p) => p.url).join(', ') || '없음');
      check('합성 Markdown에도 핵심 수치가 그대로 담긴다', markdown(page).includes('19,000원') && markdown(page).includes('99.98%'), markdown(page).slice(0, 80));
    },
  },
  {
    id: 'snapshot-redaction',
    role: SAFE,
    title: '접근성 스냅샷([eN])을 만들고 비밀번호·토큰 입력 칸을 자동 마스킹한다',
    why: '에이전트가 페이지를 이해하고 조작하려면 토큰 효율적인 ref 트리가 필요하지만, 민감한 값은 절대 LLM에 노출되면 안 됩니다.',
    setup: '일반 검색 칸, 비밀번호 칸, API 토큰 칸, 버튼이 섞인 대시보드 페이지를 snapshot 모드로 읽습니다.',
    async run({ check, lab }) {
      const { web, read, crawler } = await lab();
      await crawler.grants.add(always(web.app.site));
      const page = await read(web.app.url('/interactive'), false, { extractMode: 'snapshot' });
      const snap = page.snapshot;
      check('접근성 스냅샷과 [role eN] ref 노드를 생성한다', Boolean(snap && snap.nodes.length >= 4 && snap.outline.includes('e1]')), `${snap?.nodes.length ?? 0}개 노드`);
      check('비밀번호와 API 토큰 입력 칸을 자동 마스킹한다', (snap?.redactedCount ?? 0) >= 2 && !snap!.outline.includes('top-secret-9999') && !snap!.outline.includes('tok_live_abc123') && snap!.outline.includes('[REDACTED]'), `마스킹 ${snap?.redactedCount ?? 0}건`);
    },
  },
  {
    id: 'companion-guard',
    role: COMPANION,
    title: '동승 보안 가드가 금융 도메인·미승인 쓰기·동시 탭 폭주·네트워크 토큰을 막는다',
    why: '사용자의 실제 브라우저에 동승할 때는 금융 오조작과 무단 클릭·토큰 유출을 구조적으로 차단해야 합니다.',
    setup: '모의 동승 브라우저를 createCompanionGuard로 감싸 차단 도메인, 쓰기 승인 거절/허락, 탭 상한, 네트워크 토큰 마스킹을 시험합니다.',
    async run({ check }) {
      const openTabs = new Map<string, CompanionTab>();
      let allowWrite = false;
      const rawHtml = '<!doctype html><title>폼</title><form><input id="q" name="q" /><input id="pw" name="password" type="password" value="secret" /><button id="go">실행</button></form>';
      const fakeCompanion: BrowserCompanion = {
        status: () => ({ state: 'connected', browser: 'MockChrome', profile: 'Default', protocolVersion: 1, tabGroup: 'Agent', tabsCount: openTabs.size }),
        onStatus: () => () => undefined,
        listTabs: async () => [...openTabs.values()],
        openTab: async (url) => {
          const tab: CompanionTab = { tabId: `t-${openTabs.size + 1}`, url, title: url, active: true, group: 'Agent' };
          openTabs.set(tab.tabId, tab);
          return tab;
        },
        closeTab: async (tabId) => void openTabs.delete(tabId),
        readTab: async (tabId) => {
          const tab = openTabs.get(tabId)!;
          const extracted = extractPage({ url: tab.url, mime: 'text/html', charset: 'utf-8', bytes: new TextEncoder().encode(rawHtml) });
          return { tabId, url: tab.url, title: '폼', html: rawHtml, frames: [], extracted, snapshot: buildPageSnapshot(rawHtml, tab.url) };
        },
        act: async (tabId, action: CompanionAction) => ({ ok: true, url: openTabs.get(tabId)?.url ?? 'https://app.example/form', title: `ran:${action.kind}` }),
        capture: async () => ({ mime: 'image/png', bytes: new Uint8Array([137, 80, 78, 71]) }),
        readNetwork: async () => [
          { url: 'https://app.example/api?q=hello&access_token=tok_secret_99&api_key=key123', method: 'GET', status: 200, resourceType: 'Fetch', contentType: 'application/json', durationMs: 12 },
        ],
      };

      const guarded = createCompanionGuard(fakeCompanion, {
        maxConcurrentTabs: 1,
        minGapMs: 0,
        approveAction: async () => allowWrite,
      });

      const bankCode = await failure(guarded.openTab('https://ibk.co.kr/login'));
      check('금융·결제 민감 사이트는 action_denied로 차단한다', bankCode === 'action_denied', bankCode);

      const tab = await guarded.openTab('https://app.example/form');
      const capCode = await failure(guarded.openTab('https://app.example/second'));
      check('동시 탭 상한을 넘으면 rate_limited로 막는다', capCode === 'rate_limited', capCode);

      const read = await guarded.readTab(tab.tabId, { mode: 'snapshot' });
      const pwNode = read.snapshot.nodes.find((n) => n.sensitive);
      const qNode = read.snapshot.nodes.find((n) => n.selector === '#q');

      const denied = await guarded.act(tab.tabId, { kind: 'type', ref: qNode!.ref, text: '검색어' });
      check('승인 없는 쓰기 동작(type)은 action_denied로 거절한다', !denied.ok && denied.code === 'action_denied', denied.ok ? 'ok' : denied.code);

      allowWrite = true;
      const sensitiveWrite = await guarded.act(tab.tabId, { kind: 'type', ref: pwNode!.ref, text: '1234' });
      check('승인이 켜져 있어도 비밀번호·민감 칸 입력은 절대 막는다', !sensitiveWrite.ok && sensitiveWrite.code === 'action_denied', sensitiveWrite.ok ? 'ok' : sensitiveWrite.code);

      const allowed = await guarded.act(tab.tabId, { kind: 'type', ref: qNode!.ref, text: '검색어' });
      check('승인된 일반 입력은 ref→선택자 변환 후 실행한다', allowed.ok, allowed.ok ? allowed.title : allowed.code);

      const net = await guarded.readNetwork(tab.tabId);
      check('네트워크 로그의 access_token/api_key 쿼리를 자동 마스킹한다', Boolean(net[0] && !net[0].url.includes('tok_secret_99') && !net[0].url.includes('key123') && net[0].url.includes('REDACTED')), net[0]?.url);
      await guarded.closeTab(tab.tabId);
    },
  },
  {
    id: 'companion-escalation',
    role: COMPANION,
    title: '봇 차단(403)에 걸리면 사용자 확인 후 동승 브라우저로 자동 에스컬레이션한다',
    why: '백그라운드 수집으로 막힌 사이트를 우회 공격하지 않고, 사용자 허락을 받아 동승 브라우저로 정당하게 읽습니다.',
    setup: '봇 요청에 403을 반환하는 보호 보고서를 mode="auto"로 수집합니다.',
    async run({ check, lab }) {
      const mockCompanion: BrowserCompanion = {
        status: () => ({ state: 'connected', browser: 'MockCompanion', profile: 'Default', protocolVersion: 1, tabGroup: 'Agent', tabsCount: 0 }),
        onStatus: () => () => undefined,
        listTabs: async () => [],
        openTab: async (url) => ({ tabId: 'esc-1', url, title: '보호 보고서', active: true, group: 'Agent' }),
        closeTab: async () => undefined,
        readTab: async (tabId) => {
          const html = '<!doctype html><title>동승 보고서</title><article><h1>동승 보고서</h1><p>핵심 지표는 전환율 18.4%입니다. 광고와 메뉴를 걷어 내고 본문만 남는지 보려고 넣은 문장입니다.</p></article>';
          const extracted = extractPage({ url: 'http://127.0.0.1/protected', mime: 'text/html', charset: 'utf-8', bytes: new TextEncoder().encode(html) });
          return { tabId, url: 'http://127.0.0.1/protected', title: '동승 보고서', html, frames: [], extracted, snapshot: buildPageSnapshot(html, 'http://127.0.0.1/protected') };
        },
        act: async () => ({ ok: true, url: 'http://127.0.0.1/protected', title: '동승 보고서' }),
        capture: async () => ({ mime: 'image/png', bytes: new Uint8Array([137, 80, 78, 71]) }),
        readNetwork: async () => [],
      };
      const { web, crawl } = await lab({ companion: mockCompanion });
      const result = await crawl({ urls: [web.wall.url('/protected')], scope: 'page', mode: 'auto' });
      const askedCompanion = result.questions.some((q) => q.kind === 'companion');
      check('백그라운드 403 이후 동승 전환(companion) 물음을 띄운다', askedCompanion, result.questions.map((q) => q.kind).join(', '));
      check('허락 후 동승 브라우저(via="companion")로 본문을 읽는다', result.read.length === 1 && result.read[0]!.via === 'companion' && markdown(result.read[0]).includes('전환율 18.4%'), `${result.read[0]?.via}, ${markdown(result.read[0]).slice(0, 40)}`);
    },
  },
  {
    id: 'companion-bridge',
    role: COMPANION,
    title: '로컬 WebSocket 브리지가 페어링 코드·확장 Origin CSRF 차단·RPC·Kill Switch를 지킨다',
    why: 'Chrome MV3 확장과 데스크톱 앱을 로컬 루프백으로 안전하게 잇는 핵심 프로토콜입니다.',
    setup: '실제 127.0.0.1 브리지 서버를 띄우고 잘못된 코드(401), 악성 Origin(403), 정상 확장 핸드셰이크, RPC 호출, 강제 종료를 검증합니다.',
    async run({ check }) {
      const bridge = await createCompanionBridge({ port: 0, extract: extractPage, snapshot: buildPageSnapshot });
      try {
        const badCode = await fetch(`${bridge.url}/pair`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: 'chrome-extension://testext' },
          body: JSON.stringify({ code: '000000' }),
        });
        check('틀린 페어링 코드는 401로 거절한다', badCode.status === 401, `HTTP ${badCode.status}`);

        const csrf = await fetch(`${bridge.url}/pair`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
          body: JSON.stringify({ code: bridge.pairingCode() }),
        });
        check('일반 웹사이트 Origin의 페어링 시도는 403 CSRF로 막는다', csrf.status === 403, `HTTP ${csrf.status}`);

        const paired = await fetch(`${bridge.url}/pair`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: 'chrome-extension://testext' },
          body: JSON.stringify({ code: bridge.pairingCode() }),
        });
        const { token } = (await paired.json()) as { token: string };
        check('정상 확장 Origin + 6자리 코드로 세션 토큰을 발급한다', paired.status === 200 && Boolean(token), `HTTP ${paired.status}`);

        // 실제 RFC 6455 클라이언트 연결로 확장 핸드셰이크 및 RPC 응답 시뮬레이션
        const socket = createConnection({ host: '127.0.0.1', port: bridge.port });
        const wsKey = Buffer.from('web-crawler-test').toString('base64');
        const expectedAccept = createHash('sha1').update(`${wsKey}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
        const sendMaskedText = (text: string) => {
          const payload = Buffer.from(text, 'utf8');
          const mask = Buffer.from([1, 2, 3, 4]);
          const masked = Buffer.alloc(payload.length);
          for (let i = 0; i < payload.length; i += 1) masked[i] = payload[i]! ^ mask[i % 4]!;
          const header = payload.length < 126
            ? Buffer.from([0x81, 0x80 | payload.length])
            : Buffer.from([0x81, 0x80 | 126, (payload.length >> 8) & 0xff, payload.length & 0xff]);
          socket.write(Buffer.concat([header, mask, masked]));
        };

        let upgraded = false;
        let rx = Buffer.alloc(0);
        const ready = new Promise<void>((resolveReady, rejectReady) => {
          socket.on('error', rejectReady);
          socket.on('data', (chunk) => {
            rx = Buffer.concat([rx, chunk]);
            if (!upgraded) {
              const split = rx.indexOf('\r\n\r\n');
              if (split === -1) return;
              const head = rx.subarray(0, split).toString('utf8');
              if (!head.includes(expectedAccept)) return rejectReady(new Error('WS accept mismatch'));
              upgraded = true;
              rx = rx.subarray(split + 4);
              sendMaskedText(JSON.stringify({ type: 'hello', protocolVersion: 1, browser: 'ChromeTest', profile: 'Default' }));
              resolveReady();
            }
            while (upgraded && rx.length >= 2) {
              let len = rx[1]! & 0x7f;
              let off = 2;
              if (len === 126) {
                if (rx.length < 4) break;
                len = rx.readUInt16BE(2);
                off = 4;
              }
              if (rx.length < off + len) break;
              const opcode = rx[0]! & 0x0f;
              const body = rx.subarray(off, off + len);
              rx = rx.subarray(off + len);
              if (opcode === 0x01) {
                const msg = JSON.parse(body.toString('utf8')) as { id?: string; method?: string };
                if (msg.id && msg.method) {
                  if (msg.method === 'listTabs') {
                    sendMaskedText(JSON.stringify({ id: msg.id, result: [{ tabId: 'ext-7', url: 'https://example.org', title: '확장 탭', active: true, group: 'Agent' }] }));
                  } else if (msg.method === 'readTab') {
                    sendMaskedText(JSON.stringify({ id: msg.id, result: { tabId: 'ext-7', url: 'https://example.org', title: '확장 탭', html: '<!doctype html><title>확장 탭</title><article><h1>확장 탭</h1><p>브리지로 읽은 실제 탭 본문입니다. 광고와 메뉴를 걷어 내고 본문만 남는지 보려고 넣은 문장입니다.</p></article>', frames: [] } }));
                  }
                }
              }
            }
          });
        });

        socket.write(
          `GET /ws?token=${encodeURIComponent(token)} HTTP/1.1\r\nHost: 127.0.0.1:${bridge.port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nOrigin: chrome-extension://testext\r\nSec-WebSocket-Key: ${wsKey}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
        );
        await ready;
        await new Promise((r) => setTimeout(r, 40));
        check('핸드셰이크 완료 후 브리지 상태가 connected가 된다', bridge.status().state === 'connected' && bridge.status().browser === 'ChromeTest', JSON.stringify(bridge.status()));

        const tabs = await bridge.listTabs();
        const tabRead = await bridge.readTab('ext-7');
        check('WebSocket RPC로 확장 탭 목록과 본문·스냅샷을 왕복 조회한다', tabs.length === 1 && tabRead.extracted.page.content.kind === 'text' && tabRead.extracted.page.content.markdown.includes('브리지로 읽은 실제 탭 본문'), `${tabs.length}탭, ${tabRead.title}`);

        bridge.disconnect();
        await new Promise((r) => setTimeout(r, 40));
        socket.destroy();
        check('Kill Switch(disconnect) 호출 즉시 연결이 끊긴다', bridge.status().state !== 'connected', bridge.status().state);
      } finally {
        await bridge.close();
      }
    },
  },
  {
    id: 'electron-iframe-blog',
    role: REAL,
    electron: true,
    title: '중첩 iframe(mainFrame) 안쪽의 블로그 본문을 함께 수집한다',
    why: '네이버 블로그처럼 본문이 바깥 HTML이 아니라 하위 iframe에만 들어 있는 국내 주요 플랫폼을 제대로 읽기 위해서입니다.',
    setup: '바깥 HTML은 빈 껍데기이고 mainFrame iframe 안에 본문이 들어 있는 블로그 글을 Electron 브라우저로 읽습니다.',
    async run({ check, lab }) {
      const { web, read, crawler } = await lab();
      await crawler.grants.add(always(web.blog.site));
      const page = await read(web.blog.url('/post/101'));
      check('하위 iframe을 함께 수집해 본문 수치를 꺼낸다', page.via === 'browser' && (page.frameCount ?? 0) >= 1 && markdown(page).includes('초당 1,450건'), `via=${page.via}, frames=${page.frameCount}, ${markdown(page).slice(0, 45)}`);
      check('iframe 안의 저자·링크도 복원한다', page.links.some((href) => href.includes('/frame/post-102')), page.links.join(', '));
    },
  },
  {
    id: 'electron-companion',
    role: REAL,
    electron: true,
    title: '내장 Electron CDP 동승 브라우저로 스냅샷·조작·캡처·네트워크 감시를 수행한다',
    why: 'Chrome 확장이 없어도 앱 내장 Chromium + CDP만으로 상호작용형 웹 리서치를 안전하게 수행할 수 있어야 합니다.',
    setup: '상호작용 대시보드 탭을 열고 [eN] ref로 검색어 입력 → 버튼 클릭 → 결과 갱신 → PNG 캡처 → CDP 네트워크 토큰 마스킹을 차례로 검증합니다.',
    async run({ check, lab }) {
      const { web, electron } = await lab();
      const guarded = createCompanionGuard(electron.companion, {
        minGapMs: 0,
        approveAction: async () => true,
      });
      const tab = await guarded.openTab(web.app.url('/interactive'), { background: true });
      try {
        const before = await guarded.readTab(tab.tabId, { mode: 'snapshot' });
        const inputNode = before.snapshot.nodes.find((n) => n.selector === '#query-input');
        const btnNode = before.snapshot.nodes.find((n) => n.selector === '#run-btn');
        check('접근성 스냅샷에서 입력 칸·버튼 ref를 찾고 민감 칸을 마스킹한다', Boolean(inputNode && btnNode && before.snapshot.redactedCount >= 2), `input=${inputNode?.ref}, btn=${btnNode?.ref}, redacted=${before.snapshot.redactedCount}`);

        const typed = await guarded.act(tab.tabId, { kind: 'type', ref: inputNode!.ref, text: '핵심서버', clear: true });
        const clicked = await guarded.act(tab.tabId, { kind: 'click', ref: btnNode!.ref });
        await new Promise((r) => setTimeout(r, 300));
        const after = await guarded.readTab(tab.tabId, { mode: 'auto' });
        const afterText = after.extracted.page.content.kind === 'text' ? after.extracted.page.content.markdown : '';
        check('ref 기반 type + click 후 페이지의 비동기 조회 결과가 반영된다', typed.ok && clicked.ok && (after.html.includes('결과: 핵심서버 (14건)') || afterText.includes('핵심서버')), after.html.includes('핵심서버 (14건)') ? '결과: 핵심서버 (14건)' : afterText.slice(0, 60));

        const shot = await guarded.capture(tab.tabId);
        check('실제 PNG 스크린샷을 캡처한다', shot.mime === 'image/png' && shot.bytes.length > 500 && shot.bytes[0] === 0x89 && shot.bytes[1] === 0x50, `${shot.bytes.length}바이트`);

        const net = await guarded.readNetwork(tab.tabId);
        const apiCall = net.find((entry) => entry.url.includes('/api/lookup'));
        check('CDP 네트워크 로그가 XHR을 기록하고 token 쿼리를 마스킹한다', Boolean(apiCall && !apiCall.url.includes('secret_query_tok_42') && apiCall.url.includes('REDACTED')), apiCall?.url ?? `총 ${net.length}건`);
      } finally {
        await guarded.closeTab(tab.tabId);
      }
    },
  },
];
