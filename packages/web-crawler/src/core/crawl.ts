import { cleanUrl, shouldFollow, siteOf } from './address';
import { CrawlError } from './errors';
import { isGranted } from './grants';
import type { CrawlAnswer, CrawlHost, CrawlQuestion, CrawlReport, CrawlRequest, PageOutcome, WebCrawler } from './types';

const MAX_PAGES = 500;

export function readCrawlRequest(input: unknown): CrawlRequest {
  const { urls, scope = 'page', maxPages = 30, maxDepth = 2, mode = 'background', extractMode = 'auto' } = (input ?? {}) as Partial<CrawlRequest>;
  if (!Array.isArray(urls) || urls.length === 0 || !urls.every((url) => typeof url === 'string')) throw new CrawlError('bad_address', '읽을 주소가 필요합니다');
  if (!['page', 'section', 'site'].includes(scope)) throw new CrawlError('bad_address', `모르는 범위입니다: ${String(scope)}`);
  if (!['auto', 'background', 'companion'].includes(mode)) throw new CrawlError('bad_address', `모르는 수집 경로입니다: ${String(mode)}`);
  if (!['auto', 'article', 'structured', 'snapshot'].includes(extractMode)) throw new CrawlError('bad_address', `모르는 추출 방식입니다: ${String(extractMode)}`);
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > MAX_PAGES) throw new CrawlError('bad_address', `한 번에 1쪽부터 ${MAX_PAGES}쪽까지 읽을 수 있습니다`);
  if (!Number.isInteger(maxDepth) || maxDepth < 0) throw new CrawlError('bad_address', '깊이는 0 이상이어야 합니다');
  return { urls: [...new Set(urls.map((url) => cleanUrl(url)))], scope, maxPages, maxDepth, mode, extractMode };
}

/** 화면에서 온 답. 물어보지 않은 사이트를 허락하지 못하게 한다 */
function readAnswer(value: unknown, asked: readonly string[]): CrawlAnswer {
  const { allow, always } = (value ?? {}) as Partial<CrawlAnswer>;
  return { allow: Array.isArray(allow) ? asked.filter((site) => allow.includes(site)) : [], always: always === true };
}

/**
 * 여러 장을 모은다. 허락을 받고, 읽고, 새로 찾은 주소를 다음 차례에 읽는다.
 * 로그인은 읽을 수 있는 것을 다 읽은 뒤에 한꺼번에 묻는다. 사용자가 자리에 없어도 나머지는 끝나 있다.
 * 같은 요청으로 다시 부르면 같은 차례로 돈다. readMany가 앞의 결과를 기억하면 끊긴 곳부터 이어진다.
 */
export async function crawl(crawler: WebCrawler, request: CrawlRequest, host: CrawlHost): Promise<CrawlReport> {
  const { urls: seeds, scope, maxPages, maxDepth, mode = 'background' } = request;
  const { run, signal, report = () => undefined } = host;
  const { grants } = crawler;
  const outcomes = new Map<string, PageOutcome>();
  /** 찾은 주소와, 준 주소에서 몇 번 타고 들어왔는지 */
  const known = new Map<string, number>(seeds.map((url) => [url, 0]));
  const signedInSites = new Set<string>();
  const companionSites = new Set<string>();
  const asked = new Set<string>();
  let queue = [...seeds];
  let round = 0;
  let done = 0;

  const isOpen = (site: string, signedIn = false) => isGranted(grants, site, run, signedIn);
  async function ask(question: CrawlQuestion) {
    for (const site of question.sites) asked.add(`${question.kind}:${site}`);
    const { allow, always } = readAnswer(await host.ask(question), question.sites);
    signal.throwIfAborted();
    for (const site of allow) await grants.add({ site, run: always ? null : run, signedIn: question.kind === 'login' || question.kind === 'companion', grantedAt: Date.now() });
    return allow;
  }
  /** 아직 허락받지 않은 사이트만 묻는다 */
  async function askConsent(sites: string[], moved: boolean) {
    const closed: string[] = [];
    for (const site of new Set(sites)) if (!(await isOpen(site)) && !asked.has(`consent:${site}`)) closed.push(site);
    if (closed.length > 0) await ask({ kind: 'consent', sites: closed, scope, maxPages, moved });
  }
  function found(urls: readonly string[], depth: number) {
    if (depth > maxDepth) return;
    for (const url of urls) {
      if (known.has(url) || !shouldFollow(url, seeds, scope)) continue;
      known.set(url, depth);
      queue.push(url);
    }
  }

  await askConsent(seeds.map(siteOf), false);
  if (scope !== 'page') {
    for (const seed of seeds) {
      if (!(await isOpen(siteOf(seed)))) continue;
      report({ doing: '사이트 지도를 찾는 중', done, total: maxPages });
      const pages = await crawler.discover(seed, { run, signal }).catch((error: unknown) => {
        signal.throwIfAborted();
        if (error instanceof CrawlError) return [];
        throw error;
      });
      found(pages.map(({ url }) => url), Math.min(1, maxDepth));
    }
  }

  async function readRound(batch: string[], signedIn: boolean, companion = false) {
    round += 1;
    report({ doing: `${round}번째 묶음 ${batch.length}쪽을 ${companion ? '동승 브라우저로 ' : ''}읽는 중`, done, total: Math.min(maxPages, known.size) });
    const results = await host.readMany(batch, { round, signedIn, ...(companion && { companion: true }) });
    signal.throwIfAborted();
    for (const result of results) {
      outcomes.set(result.url, result);
      if (!result.ok) continue;
      // 주소가 달라도 옮겨 간 곳이 같으면 다시 읽지 않는다
      const depth = known.get(result.url) ?? 0;
      if (!known.has(result.finalUrl)) known.set(result.finalUrl, depth);
      found(result.links, depth + 1);
    }
    done = [...outcomes.values()].filter(({ ok }) => ok).length;
  }

  for (;;) {
    while (queue.length > 0) {
      const room = maxPages - outcomes.size;
      if (room <= 0) break;
      const batch = queue.slice(0, room);
      queue = queue.slice(room);
      const refused: string[] = [];
      const plain: string[] = [];
      const mine: string[] = [];
      const riding: string[] = [];
      for (const url of batch) {
        const site = siteOf(url);
        if (!(await isOpen(site))) refused.push(url);
        else if (mode === 'companion' || companionSites.has(site)) riding.push(url);
        else (signedInSites.has(site) ? mine : plain).push(url);
      }
      for (const url of refused) outcomes.set(url, { url, ok: false, code: 'needs_consent', message: '이 사이트를 읽어도 된다는 허락을 받지 못했습니다' });
      if (plain.length > 0) await readRound(plain, false, false);
      if (mine.length > 0) await readRound(mine, true, false);
      if (riding.length > 0) await readRound(riding, true, true);
    }

    // 다른 사이트로 옮겨 가다 멈춘 것, 로그인이 필요한 것, 동승 전환 후보를 모아 한 번만 묻는다
    const stuck = [...outcomes.values()].filter((outcome) => !outcome.ok);
    const moved = stuck.filter(({ code }) => code === 'needs_consent').flatMap(({ url, site }) => (site && !asked.has(`consent:${site}`) ? [{ url, site }] : []));
    const locked = stuck.filter(({ url, code }) => code === 'needs_login' && !signedInSites.has(siteOf(url)) && !asked.has(`login:${siteOf(url)}`));
    const companionReady = mode === 'auto' && crawler.companion?.status().state === 'connected';
    const blockedForCompanion = companionReady
      ? stuck.filter(({ url, code }) => (code === 'blocked' || code === 'robots_denied') && !companionSites.has(siteOf(url)) && !asked.has(`companion:${siteOf(url)}`))
      : [];
    if (moved.length === 0 && locked.length === 0 && blockedForCompanion.length === 0) break;

    const again: string[] = [];
    if (moved.length > 0) {
      await askConsent(moved.map(({ site }) => site), true);
      for (const { url, site } of moved) if (await isOpen(site)) again.push(url);
    }
    for (const site of new Set(locked.map(({ url }) => siteOf(url)))) {
      const pages = locked.filter(({ url }) => siteOf(url) === site);
      const open = (await isOpen(site, true)) || (await ask({ kind: 'login', sites: [site], url: pages[0]!.url, pages: pages.length })).length > 0;
      if (!open) continue;
      signedInSites.add(site);
      again.push(...pages.map(({ url }) => url));
    }
    for (const site of new Set(blockedForCompanion.map(({ url }) => siteOf(url)))) {
      const pages = blockedForCompanion.filter(({ url }) => siteOf(url) === site);
      const allowed = await ask({ kind: 'companion', sites: [site], url: pages[0]!.url, reason: pages[0]!.message, pages: pages.length });
      if (allowed.length === 0) continue;
      companionSites.add(site);
      again.push(...pages.map(({ url }) => url));
    }
    for (const url of again) outcomes.delete(url);
    queue = [...again, ...queue];
  }
  return { pages: [...outcomes.values()], left: queue.length };
}
