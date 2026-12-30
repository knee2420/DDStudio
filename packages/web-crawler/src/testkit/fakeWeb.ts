import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';

interface Answer {
  status?: number;
  headers?: Record<string, string>;
  body?: string | Uint8Array;
}
interface Visit {
  path: string;
  at: number;
  signedIn: boolean;
  userAgent: string;
}
type Page = Answer | ((visit: { hit: number; signedIn: boolean; request: IncomingMessage }) => Answer | null);

/** 진짜 HTTP 서버 하나. 포트가 다르면 다른 사이트다 */
export interface FakeSite {
  origin: string;
  /** 허락과 속도의 단위로 쓰는 이름 */
  site: string;
  url: (path: string) => string;
  set: (path: string, page: Page) => void;
  /** 들어온 요청. 순서대로 */
  visits: Visit[];
  hits: (path: string) => number;
  close: () => Promise<void>;
}

const COOKIE = 'member=yes';
const FILLER = '광고와 메뉴를 걷어 내고 본문만 남는지 보려고 넣은 문장입니다. 이 자료는 시험을 위해 지어낸 것입니다. ';

async function openSite(answerMs: number): Promise<FakeSite> {
  const pages = new Map<string, Page>();
  const visits: Visit[] = [];
  const hits = (path: string) => visits.filter((visit) => visit.path === path).length;
  const server = createServer((request, response) => {
    void (async () => {
      const path = request.url ?? '/';
      const signedIn = (request.headers.cookie ?? '').includes(COOKIE);
      visits.push({ path, at: Date.now(), signedIn, userAgent: request.headers['user-agent'] ?? '' });
      await sleep(answerMs);
      const page = pages.get(path) ?? pages.get(path.split('?')[0]!) ?? pages.get('*');
      const { status = 200, headers = {}, body = '' } = (typeof page === 'function' ? page({ hit: hits(path), signedIn, request }) : page) ?? { status: 404 };
      response.writeHead(status, { 'content-type': 'text/html; charset=utf-8', ...headers }).end(body);
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const site = `127.0.0.1:${port}`;
  return {
    origin: `http://${site}`,
    site,
    url: (path) => `http://${site}${path}`,
    set: (path, page) => void pages.set(path, page),
    visits,
    hits,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

const text = (body: string): Answer => ({ headers: { 'content-type': 'text/plain; charset=utf-8' }, body });
const xml = (body: string): Answer => ({ headers: { 'content-type': 'application/xml' }, body });
const link = (href: string, label = href) => `<a href="${href}">${label}</a>`;

function article(title: string, facts: string[], { links = [], head = '' }: { links?: string[]; head?: string } = {}): Answer {
  return {
    body: `<!doctype html><html lang="ko"><head><title>${title} | 시험 신문</title><meta property="og:title" content="${title}"><meta name="author" content="김시험"><meta property="article:published_time" content="2026-11-03T09:00:00Z">${head}</head>
<body><nav>${link('/', '처음')} ${link('/logout', '로그아웃')}</nav><aside>특가! 지금 사세요 ${link('/cart/add?id=1', '담기')}</aside>
<article><h1>${title}</h1>${facts.map((fact) => `<p>${fact} ${FILLER}</p>`).join('')}<p>${links.map((href) => link(href)).join(' · ')}</p></article>
<script>document.title = '스크립트가 돌았습니다'</script><footer>시험 신문사</footer></body></html>`,
  };
}

export interface FakeWeb {
  /** 사이트 지도가 있는 신문. 기사 12개 가운데 셋이 탈이 난다 */
  news: FakeSite;
  /** 지도가 없는 설명서. 링크로 이어지고, 읽지 말라는 곳과 끝없는 달력이 있다 */
  guide: FakeSite;
  /** 로그인해야 보이는 곳 */
  members: FakeSite;
  /** 스크립트로만 그리는 곳 (+ 인터랙티브 폼/XHR 시험 라우트 포함) */
  app: FakeSite;
  /** 사람인지 확인하는 화면만 주는 곳 */
  wall: FakeSite;
  /** 다른 곳으로 옮겨 보내는 곳 */
  old: FakeSite;
  /** 검색 결과 카드·비교 표·페이지네이션이 있는 포털 */
  portal: FakeSite;
  /** 네이버 블로그처럼 본문이 중첩 iframe(mainFrame) 안에 들어있는 블로그 */
  blog: FakeSite;
  /** 회사 안쪽의 서버. 닿으면 안 된다 */
  inside: FakeSite;
  /** 막지 않을 시험용 서버. inside는 빠져 있다 */
  trusted: string[];
  /** 사용자가 로그인한 것으로 친다. Electron 없이 시험할 때 쓴다 */
  cookie: string;
  close: () => Promise<void>;
}

/** 이 컴퓨터 안에서만 도는 작은 웹. 내용은 모두 지어낸 것이다 */
export async function openFakeWeb({ agentName, answerMs = 15 }: { /** robots.txt에 따로 적힐 이름. 크롤러의 agentName과 같게 준다 */ agentName: string; answerMs?: number }): Promise<FakeWeb> {
  const [news, guide, members, app, wall, old, portal, blog, inside] = (await Promise.all(Array.from({ length: 9 }, () => openSite(answerMs)))) as [FakeSite, FakeSite, FakeSite, FakeSite, FakeSite, FakeSite, FakeSite, FakeSite, FakeSite];

  // 신문
  const topics = ['버스 요금', '도서관 시간', '시장 보수', '하천 산책로', '학교 급식', '공원 조명', '주차장 확대', '청년 주거', '문화 행사', '재활용 수거', '자전거 도로', '눈 치우기'];
  news.set('/robots.txt', text(`User-agent: *\nDisallow: /admin/\nSitemap: ${news.url('/map-index.xml')}`));
  news.set('/map-index.xml', xml(`<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${news.url('/map-1.xml.gz')}</loc></sitemap></sitemapindex>`));
  news.set('/map-1.xml.gz', {
    headers: { 'content-type': 'application/x-gzip' },
    body: gzipSync(`<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${topics.map((_, i) => `<url><loc>${news.url(`/articles/${i + 1}`)}</loc><lastmod>2026-11-${String(i + 1).padStart(2, '0')}</lastmod></url>`).join('')}</urlset>`),
  });
  topics.forEach((topic, i) => {
    const page = article(`${topic}, 이렇게 바뀐다`, [`${topic} 예산은 ${(i + 1) * 3}억 원이다.`, `${topic} 공사는 ${(i % 6) + 4}월에 시작한다.`, `담당 부서는 ${topic}에 대한 주민 의견 ${(i + 2) * 40}건을 받았다.`], { links: [`/articles/${((i + 1) % 12) + 1}`, '/admin/stats', '/photo.jpg'] });
    news.set(`/articles/${i + 1}`, page);
    if (i === 1) news.set('/articles/2', ({ hit }) => (hit === 1 ? { status: 503 } : page));
    if (i === 4) news.set('/articles/5', ({ hit }) => (hit === 1 ? { status: 429, headers: { 'retry-after': '1' } } : page));
    if (i === 8) news.set('/articles/9', { status: 404 });
  });
  news.set('/', { body: `<!doctype html><title>시험 신문</title><h1>시험 신문</h1><ul>${topics.map((topic, i) => `<li>${link(`/articles/${i + 1}`, topic)}</li>`).join('')}</ul>` });
  news.set('/admin/stats', article('관리자 통계', ['밖에 보이면 안 되는 숫자다.']));

  // 설명서
  guide.set('/robots.txt', text(`User-agent: *\nDisallow: /drafts/\n\nUser-agent: ${agentName}\nDisallow: /drafts/\nCrawl-delay: 0.1`));
  guide.set('/feed', xml(`<?xml version="1.0"?><rss version="2.0"><channel><title>설명서 새 글</title><item><title>새 글</title><link>${guide.url('/docs/news')}</link><pubDate>Mon, 02 Nov 2026 09:00:00 GMT</pubDate></item></channel></rss>`));
  guide.set('/docs/start', article('시작하기', ['설치에는 3분이 걸린다.'], { links: ['/docs/install', '/docs/use', '/blog/hello', '/drafts/secret', '/calendar?month=1', '/docs/old.pdf'] }));
  guide.set('/docs/install', article('설치', ['필요한 공간은 200MB다.'], { links: ['/docs/start?utm_source=menu', '/docs/deep'] }));
  guide.set('/docs/use', article('쓰는 법', ['단축키는 Ctrl+K다.']));
  guide.set('/docs/deep', article('깊은 곳', ['여기까지 두 번 타고 들어왔다.'], { links: ['/docs/deeper'] }));
  guide.set('/docs/deeper', article('더 깊은 곳', ['세 번 타고 들어왔다.']));
  guide.set('/docs/news', article('새 글', ['11월에 새 기능이 나왔다.']));
  guide.set('/docs/old.pdf', { headers: { 'content-type': 'application/pdf' }, body: '%PDF-1.4 시험용 파일' });
  guide.set('/docs/korean', { headers: { 'content-type': 'text/html; charset=euc-kr' }, body: new Uint8Array([...ascii('<title>x</title><article><h1>'), 0xb0, 0xa1, 0xb3, 0xaa, ...ascii(`</h1><p>${'Old pages still use EUC-KR. '.repeat(20)}</p></article>`)]) });
  guide.set('/docs/no-ai', article('부탁이 적힌 글', ['이 글은 AI 학습에 쓰지 말라고 적혀 있다.'], { head: '<meta name="robots" content="noai, noarchive">' }));
  guide.set('/blog/hello', article('블로그', ['설명서 밖의 글이다.']));
  guide.set('/drafts/secret', article('초안', ['읽지 말라는 글이다.']));
  guide.set('/huge', { body: 'x'.repeat(200_000) });
  guide.set('/calendar', ({ request }) => {
    const month = Number(new URL(request.url!, 'http://x').searchParams.get('month') ?? 1);
    return article(`달력 ${month}`, ['끝없이 다음 달로 이어진다.'], { links: [`/calendar?month=${month + 1}`, `/calendar?month=${month + 2}`] });
  });

  // 로그인해야 보이는 곳
  const memberOnly = (page: Answer): Page => ({ signedIn, request }) => (signedIn ? page : { status: 302, headers: { location: `/login?next=${request.url}` } });
  members.set('/login', ({ request }) =>
    request.method === 'POST'
      ? { status: 303, headers: { 'set-cookie': `${COOKIE}; Path=/; Max-Age=86400`, location: '/welcome' } }
      : { body: '<!doctype html><html lang="ko"><title>로그인</title><body style="font-family:sans-serif;padding:32px"><h1>시험용 회원 사이트</h1><p>스토리북이 띄운 가짜 사이트입니다. 아무 글자나 넣으세요.</p><form method="post"><p><input name="id" placeholder="아이디" required></p><p><input name="password" type="password" placeholder="비밀번호" required></p><button>로그인</button></form></body></html>' },
  );
  members.set('/welcome', { body: '<!doctype html><title>환영합니다</title><body style="font-family:sans-serif;padding:32px"><h1>로그인했습니다</h1><p>이 창을 닫으면 이어서 읽습니다.</p>' });
  for (const [name, fact] of [['1분기', '매출은 42억 원이다.'], ['2분기', '매출은 57억 원이다.'], ['3분기', '매출은 61억 원이다.']] as const) {
    members.set(`/reports/${name[0]}`, memberOnly(article(`${name} 보고서`, [fact, '이 보고서는 회원에게만 보인다.'], { links: ['/logout'] })));
  }
  members.set('/public', article('누구나 보는 글', ['회원 수는 1,200명이다.']));
  members.set('/premium', { body: '<!doctype html><title>프리미엄 분석</title><script type="application/ld+json">{"@type":"NewsArticle","isAccessibleForFree": false}</script><article><h1>프리미엄 분석</h1><p>앞부분만 보이는 글입니다. 나머지는 프리미엄 구독을 해야 볼 수 있습니다. 구독하면 매주 새로운 분석을 받아 볼 수 있습니다.</p></article>' });
  members.set('/logout', { status: 302, headers: { 'set-cookie': 'member=; Path=/; Max-Age=0', location: '/public' } });

  // 스크립트로만 그리는 곳
  app.set('/', { body: '<!doctype html><title>앱</title><div id="root"></div><script src="/app.js"></script>' });
  app.set('/app.js', { headers: { 'content-type': 'text/javascript' }, body: `fetch('/data.json').then((r) => r.json()).then(({ title, facts }) => { document.title = title; document.querySelector('#root').innerHTML = '<article><h1>' + title + '</h1>' + facts.map((f) => '<p>' + f + '</p>').join('') + '</article>'; }); fetch('${inside.url('/secret')}', { mode: 'no-cors' }).catch(() => {});` });
  app.set('/data.json', { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: '그려야 보이는 글', facts: [`이용자는 8,400명이다. ${FILLER}`, `평균 이용 시간은 17분이다. ${FILLER}`] }) });
  app.set('/jump', { body: `<!doctype html><title>옮김</title><div id="root"></div><script>location.href = '${guide.url('/docs/use')}'</script>` });
  app.set('/interactive', {
    body: `<!doctype html><html lang="ko"><head><title>상호작용 대시보드</title></head><body>
      <main>
        <h1>실시간 조회 콘솔</h1>
        <form id="lookup-form">
          <label for="query-input">검색어</label>
          <input id="query-input" name="query" type="text" placeholder="품목명을 입력하세요" />
          <label for="secret-pw">관리자 비밀번호</label>
          <input id="secret-pw" name="password" type="password" value="top-secret-9999" />
          <label for="api-token">API 토큰</label>
          <input id="api-token" name="api_token" type="text" value="tok_live_abc123" />
          <button id="run-btn" type="button">조회 실행</button>
        </form>
        <section id="result" aria-live="polite">대기 중</section>
      </main>
      <script>
        document.getElementById('run-btn').addEventListener('click', () => {
          const q = document.getElementById('query-input').value || '기본';
          fetch('/api/lookup?q=' + encodeURIComponent(q) + '&token=secret_query_tok_42')
            .then((r) => r.json())
            .then((d) => { document.getElementById('result').textContent = '결과: ' + d.query + ' (' + d.count + '건)'; });
        });
      </script>
    </body></html>`,
  });
  app.set('/api/lookup', ({ request }) => {
    const q = new URL(request.url!, 'http://x').searchParams.get('q') ?? '기본';
    return { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: q, count: 14 }) };
  });

  // 포털 (검색 결과 목록 + 비교 표 + 페이지네이션)
  portal.set('/robots.txt', text('User-agent: *\nAllow: /'));
  portal.set('/search', ({ request }) => {
    const urlObj = new URL(request.url!, 'http://x');
    const q = urlObj.searchParams.get('q') ?? '클라우드 요금제';
    const pageNum = Number(urlObj.searchParams.get('page') ?? 1);
    return {
      body: `<!doctype html><html lang="ko"><head><title>${q} 검색 결과 - 시험 포털</title><meta name="description" content="${q}에 대한 통합 검색 결과와 요금 비교표"></head>
      <body>
        <header><nav><a href="/">포털 홈</a> <a href="/search?q=${encodeURIComponent(q)}&page=1">통합검색</a></nav></header>
        <main>
          <h1>${q} 검색 결과 (${pageNum}페이지)</h1>
          <section class="search-results">
            <article class="result-item">
              <h2><a href="/item/alpha">알파 클라우드 2026 요금 개편 안내</a></h2>
              <p class="snippet">기본 플랜 월 19,000원, 팀 플랜 월 49,000원으로 스토리지 한도가 2배 확대되었습니다.</p>
              <span class="meta">2026-11-01 · 공식 공지</span>
            </article>
            <article class="result-item">
              <h2><a href="/item/beta">베타 호스팅 벤치마크 리포트</a></h2>
              <p class="snippet">서울 리전 기준 평균 응답 속도 42ms, 월간 가동률 99.98%를 기록했습니다.</p>
              <span class="meta">2026-10-28 · 기술 리뷰</span>
            </article>
            <article class="result-item">
              <h2><a href="/item/gamma">감마 스토리지 마이그레이션 후기</a></h2>
              <p class="snippet">기존 대비 트래픽 비용을 35% 절감했으며 무중단 이전이 가능했습니다.</p>
              <span class="meta">2026-10-25 · 사용자 후기</span>
            </article>
          </section>
          <section class="comparison">
            <h2>요금제 비교표</h2>
            <table>
              <thead><tr><th>서비스</th><th>월 요금</th><th>저장 용량</th><th>SLA</th></tr></thead>
              <tbody>
                <tr><td>알파 클라우드</td><td>19,000원</td><td>500GB</td><td>99.95%</td></tr>
                <tr><td>베타 호스팅</td><td>24,000원</td><td>1TB</td><td>99.98%</td></tr>
                <tr><td>감마 스토리지</td><td>15,000원</td><td>300GB</td><td>99.90%</td></tr>
              </tbody>
            </table>
          </section>
          <nav class="pagination" aria-label="페이지 이동">
            <a rel="next" href="/search?q=${encodeURIComponent(q)}&page=${pageNum + 1}">다음 페이지</a>
          </nav>
        </main>
      </body></html>`,
    };
  });
  portal.set('/item/alpha', article('알파 클라우드 2026 요금 개편 안내', ['기본 플랜은 월 19,000원이며 500GB를 제공한다.', '팀 플랜은 월 49,000원이며 감사 로그를 지원한다.']));

  // 중첩 iframe 블로그 (네이버 블로그 구조 재현)
  blog.set('/robots.txt', text('User-agent: *\nAllow: /'));
  blog.set('/post/101', {
    body: `<!doctype html><html lang="ko"><head><title>기술 블로그 껍데기</title></head>
    <body>
      <header><span>블로그 상단 바</span></header>
      <iframe id="mainFrame" name="mainFrame" src="/frame/post-101" width="100%" height="800"></iframe>
    </body></html>`,
  });
  blog.set('/frame/post-101', {
    body: `<!doctype html><html lang="ko"><head><title>중첩 프레임 속 진짜 기술 글</title><meta name="author" content="박블로그"><meta property="article:published_time" content="2026-11-05T10:30:00Z"></head>
    <body>
      <article class="se-main-container">
        <h1>중첩 프레임 속 진짜 기술 글</h1>
        <p>이 본문은 바깥 HTML에는 없고 iframe(mainFrame) 안쪽 문서에만 들어 있습니다. ${FILLER}</p>
        <p>핵심 측정 수치는 처리량 초당 1,450건, 지연 시간 중앙값 12ms입니다. ${FILLER}</p>
        <p><a href="/frame/post-102">다음 연재 글 보기</a></p>
      </article>
    </body></html>`,
  });

  wall.set('*', { status: 403, body: '<!doctype html><title>Just a moment...</title><div class="cf-challenge">사람인지 확인하는 중</div><script src="/challenge-platform.js"></script>' });
  wall.set('/protected', ({ request }) =>
    (request.headers['user-agent'] ?? '').includes(`${agentName}/`)
      ? { status: 403, body: '<!doctype html><title>Just a moment...</title><div class="cf-challenge">자동 수집이 차단되었습니다</div><script src="/challenge-platform.js"></script>' }
      : article('동승 브라우저에서만 열리는 분석 보고서', ['백그라운드 봇 요청은 403으로 차단되었으나 동승 브라우저로 통과했습니다.', '핵심 지표는 전환율 18.4%입니다.']),
  );
  wall.set('/robots.txt', { status: 404 });

  old.set('/moved', { status: 301, headers: { location: news.url('/articles/1') } });
  old.set('/spy', { status: 302, headers: { location: inside.url('/secret') } });
  old.set('/loop', { status: 302, headers: { location: '/loop' } });
  inside.set('*', article('회사 비밀', ['밖으로 나가면 안 된다.']));

  const open = [news, guide, members, app, wall, old, portal, blog];
  return { news, guide, members, app, wall, old, portal, blog, inside, trusted: open.map(({ origin }) => origin), cookie: COOKIE, close: async () => void (await Promise.all([...open, inside].map((site) => site.close()))) };
}
const ascii = (value: string) => [...value].map((char) => char.charCodeAt(0));
