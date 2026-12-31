import { decode, extractPage } from '../page/extract';
import { readList } from '../page/lists';
import { ALLOW_ALL, readRobots, type RobotsRules } from '../page/robots';
import { cleanUrl, looksLikeSignIn, siteOf } from './address';
import { createCompanionGuard } from './companion';
import { CrawlError } from './errors';
import { isGranted, memoryGrants } from './grants';
import type { Extracted, FoundPage, PageRead, RawResponse, ReadOptions, SearchResult, WebCrawler, WebCrawlerOptions } from './types';

const MAX_MOVES = 5;
const MAX_LISTS = 10;
const ROBOTS_KEEP_MS = 60 * 60_000;
/** 로그인했는데도 이보다 짧으면 구독자용 본문을 못 본 것으로 여긴다 */
const TEASER = 600;
const ESCALATABLE_ERRORS = new Set(['blocked', 'robots_denied', 'needs_login', 'no_text', 'needs_browser']);

const needsLogin = (message = '로그인이 필요한 페이지입니다') => new CrawlError('needs_login', message);

export function createWebCrawler(options: WebCrawlerOptions): WebCrawler {
  const { request, browser, companion: rawCompanion, companionPolicy, searchProviders = [], grants = memoryGrants(), extract = extractPage, agentName, gapMs = 1_000, maxBytes = 30 * 1024 * 1024 } = options;
  const companion = rawCompanion ? createCompanionGuard(rawCompanion, companionPolicy) : undefined;
  const userAgent = `Mozilla/5.0 (compatible; ${agentName}/1.0)`;
  const robots = new Map<string, { until: number; rules: Promise<RobotsRules> }>();
  /** 사이트마다 robots.txt가 정한 간격 */
  const askedGaps = new Map<string, number>();

  /** 옮겨 가는 곳마다 enter를 먼저 부른다. 던지면 가지 않는다 */
  async function follow(start: string, signal: AbortSignal, signedIn: boolean, enter: (url: string) => Promise<void>): Promise<RawResponse & { url: string }> {
    let url = start;
    for (let moves = 0; moves <= MAX_MOVES; moves += 1) {
      await enter(url);
      const response = await request(url, { signal, signedIn, userAgent, maxBytes });
      const next = response.status >= 300 && response.status < 400 ? response.headers['location'] : undefined;
      if (!next) return { ...response, url };
      url = cleanUrl(next, url);
    }
    throw new CrawlError('server', '페이지가 계속 다른 곳으로 보냅니다');
  }

  async function loadRobots(origin: string, signal: AbortSignal): Promise<RobotsRules> {
    const response = await follow(`${origin}/robots.txt`, signal, false, async () => undefined);
    // 규칙이 없으면 읽어도 된다. 서버가 아파서 알 수 없으면 읽지 않는다 (RFC 9309)
    if (response.status >= 500 || response.status === 429) throw failureOf(response) ?? new CrawlError('server', '사이트의 규칙(robots.txt)을 확인하지 못했습니다', { temporary: true });
    return response.status === 200 ? readRobots(`${origin}/robots.txt`, decode(response.bytes, 'utf-8'), agentName) : ALLOW_ALL;
  }
  async function robotsOf(url: string, signal: AbortSignal): Promise<RobotsRules> {
    const { origin } = new URL(url);
    const kept = robots.get(origin);
    if (kept && kept.until > Date.now()) {
      const rules = await kept.rules.catch(() => null);
      if (rules) return rules;
      signal.throwIfAborted();
    }
    const rules = loadRobots(origin, signal);
    robots.set(origin, { until: Date.now() + ROBOTS_KEEP_MS, rules });
    try {
      const loaded = await rules;
      askedGaps.set(siteOf(url), loaded.gapMs);
      return loaded;
    } catch (error) {
      if (robots.get(origin)?.rules === rules) robots.delete(origin);
      throw error;
    }
  }

  async function assertRobots(url: string, signal: AbortSignal): Promise<void> {
    if (!(await robotsOf(url, signal)).allows(url)) throw new CrawlError('robots_denied', '사이트가 자동으로 읽지 말라고 적어 둔 페이지입니다 (robots.txt)');
  }

  /** 이 주소에 가도 되는지. 허락이 먼저고, 허락 없이는 robots.txt도 열지 않는다 */
  const gate = (start: string, { run = null, signedIn = false, signal }: ReadOptions) => async (url: string) => {
    if (url !== start && looksLikeSignIn(url) && !looksLikeSignIn(start)) throw needsLogin();
    const site = siteOf(url);
    if (!(await isGranted(grants, site, run, signedIn))) {
      if (signedIn && site === siteOf(start)) throw needsLogin('이 사이트를 내 계정으로 읽어도 된다는 허락이 없습니다');
      throw new CrawlError('needs_consent', url === start ? `${site}을(를) 읽어도 된다는 허락이 없습니다` : `허락받지 않은 다른 사이트로 옮겨 갑니다: ${site}`, { site });
    }
    await assertRobots(url, signal);
  };

  /** 동승 브라우저(Chrome 확장 또는 내장 CDP)로 사용자 세션을 그대로 이어받아 읽는다 */
  async function readWithCompanion(start: string, readOptions: ReadOptions): Promise<PageRead> {
    const { run = null, signal, onStep = () => undefined, extractMode = 'auto' } = readOptions;
    if (!companion || companion.status().state !== 'connected') {
      throw new CrawlError('needs_companion', '동승 브라우저(Chrome 확장 또는 내장 브라우저) 연결이 필요합니다');
    }
    const site = siteOf(start);
    if (!(await isGranted(grants, site, run, false))) {
      throw new CrawlError('needs_consent', `${site}을(를) 읽어도 된다는 허락이 없습니다`, { site });
    }
    onStep('동승 브라우저로 여는 중');
    const tab = await companion.openTab(start, { background: true, signal });
    try {
      onStep('동승 탭에서 본문·프레임·스냅샷 읽는 중');
      const seen = await companion.readTab(tab.tabId, { mode: extractMode, includeFrames: true, signal });
      const { page } = seen.extracted;
      return {
        ...page,
        snapshot: page.snapshot ?? seen.snapshot,
        via: 'companion',
        signedIn: true,
        readAt: Date.now(),
      };
    } finally {
      await companion.closeTab(tab.tabId).catch(() => undefined);
    }
  }

  return {
    grants,
    assertRobots,
    ...(companion && { companion }),
    ...(searchProviders.length > 0 && {
      async search(query: string, { providerId, max = 10, signal }: { providerId?: string; max?: number; signal: AbortSignal }): Promise<SearchResult[]> {
        const provider = providerId ? searchProviders.find((one) => one.id === providerId) : searchProviders[0];
        if (!provider) throw new CrawlError('bad_address', `등록되지 않은 검색 제공자입니다: ${providerId ?? '(없음)'}`);
        return provider.search(query, { max, signal });
      },
    }),
    gapMs: (site) => Math.max(gapMs, askedGaps.get(site) ?? 0),
    async read(address, readOptions) {
      const { signedIn = false, signal, onStep = () => undefined, mode = 'background', extractMode = 'auto' } = readOptions;
      const start = cleanUrl(address);
      if (mode === 'companion') return readWithCompanion(start, readOptions);

      const readBackground = async (): Promise<PageRead> => {
        const enter = gate(start, readOptions);
        const finish = (found: Extracted, via: PageRead['via']): PageRead => {
          const { content } = found.page;
          if (found.challenge) throw new CrawlError('blocked', '사람인지 확인하는 화면이 나왔습니다. 동승 브라우저나 웹 보기에서 직접 열어 주세요');
          const length = content.kind === 'text' ? content.markdown.length : Infinity;
          if (found.asksPassword && found.page.thin) throw needsLogin('로그인해야 본문이 보이는 페이지입니다');
          if (found.subscribersOnly && !signedIn) throw needsLogin('구독자에게만 보이는 글입니다');
          if (found.subscribersOnly && length < TEASER) throw new CrawlError('paywall', '로그인했지만 구독해야 볼 수 있는 글입니다');
          if (found.page.thin && found.page.links.length === 0) throw new CrawlError(browser ? 'no_text' : 'needs_browser', browser ? '본문을 찾지 못했습니다' : '화면에서만 그려지는 페이지입니다');
          return { ...found.page, via, signedIn, readAt: Date.now() };
        };

        onStep('여는 중');
        const response = await follow(start, signal, signedIn, enter);
        const failure = failureOf(response);
        if (failure) throw failure;
        onStep('본문을 꺼내는 중');
        const [mime = '', ...rest] = (response.headers['content-type'] ?? 'text/html').split(';').map((part) => part.trim());
        const charset = rest.find((part) => /^charset=/i.test(part))?.slice(8).replaceAll('"', '') ?? null;
        const found = await extract({ url: response.url, mime: mime.toLowerCase(), charset, bytes: response.bytes, mode: extractMode });
        const mayDraw = found.page.thin && !found.challenge && !(found.asksPassword && !signedIn) && found.page.content.kind === 'text';
        if (!mayDraw || !browser) return finish(found, 'request');

        // 받은 글에 본문이 없다. 앱 안의 브라우저로 그려 본다 (중첩 iframe 포함)
        onStep('화면을 그려서 읽는 중');
        const drawn = await browser.render(response.url, { signal, signedIn, allow: enter });
        await enter(cleanUrl(drawn.url));
        const drawnFailure = failureOf({ status: drawn.status, headers: {}, bytes: new Uint8Array() });
        if (drawnFailure) throw drawnFailure;
        return finish(await extract({ url: cleanUrl(drawn.url), mime: 'text/html', charset: 'utf-8', bytes: new TextEncoder().encode(drawn.html), frames: drawn.frames, mode: extractMode }), 'browser');
      };

      try {
        return await readBackground();
      } catch (error) {
        if (mode === 'auto' && error instanceof CrawlError && ESCALATABLE_ERRORS.has(error.code)) {
          if (companion && companion.status().state === 'connected') {
            onStep(`${error.code} 감지 → 동승 브라우저로 전환`);
            return readWithCompanion(start, readOptions);
          }
        }
        throw error;
      }
    },
    async discover(address, readOptions) {
      const start = cleanUrl(address);
      const { signedIn = false, signal, onStep = () => undefined } = readOptions;
      const enter = gate(start, readOptions);
      await enter(start);
      onStep('사이트 지도를 찾는 중');
      const { origin } = new URL(start);
      const site = siteOf(start);
      const rules = await robotsOf(start, signal);
      const queue = rules.sitemaps.length > 0 ? [...rules.sitemaps] : [`${origin}/sitemap.xml`];
      for (const feed of ['/feed', '/rss.xml', '/atom.xml']) queue.push(origin + feed);
      const seen = new Set<string>();
      const found = new Map<string, FoundPage>();
      while (queue.length > 0 && seen.size < MAX_LISTS) {
        const list = queue.shift()!;
        let url: string;
        try {
          url = cleanUrl(list, origin);
        } catch {
          continue;
        }
        if (seen.has(url) || siteOf(url) !== site) continue;
        // 지도를 찾았으면 새 글 목록은 보지 않는다
        if (found.size > 0 && /\/(feed|rss\.xml|atom\.xml)$/.test(url)) continue;
        if (seen.size > 0) await pause(Math.max(gapMs, rules.gapMs), signal);
        seen.add(url);
        const { pages, maps } = await openList(url).catch((error: unknown) => {
          signal.throwIfAborted();
          if (error instanceof CrawlError && error.code === 'rate_limited') throw error;
          return { pages: [], maps: [] };
        });
        queue.unshift(...maps);
        for (const page of pages) {
          try {
            const clean = cleanUrl(page.url, url);
            if (siteOf(clean) === site && !found.has(clean)) found.set(clean, { ...page, url: clean });
          } catch {
            // 지도에 적힌 이상한 주소는 버린다
          }
        }
      }
      return [...found.values()].sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? ''));

      async function openList(url: string) {
        const response = await follow(url, signal, signedIn, enter);
        const failure = failureOf(response);
        if (failure) throw failure;
        const packed = response.bytes[0] === 0x1f && response.bytes[1] === 0x8b;
        return readList(decode(packed ? await unzip(response.bytes, maxBytes) : response.bytes, null));
      }
    },
  };
}

function failureOf({ status, headers, bytes }: RawResponse): CrawlError | null {
  if (status >= 200 && status < 300) return null;
  const retryAfterMs = waitOf(headers['retry-after']);
  if (status === 401 || status === 407) return needsLogin();
  if (status === 402) return new CrawlError('paywall', '돈을 내야 볼 수 있는 페이지입니다');
  if (status === 404 || status === 410) return new CrawlError('not_found', '없는 페이지입니다');
  if (status === 429) return new CrawlError('rate_limited', '사이트가 잠시 뒤에 다시 오라고 합니다', { temporary: true, retryAfterMs });
  if (status >= 500) return new CrawlError('server', `사이트가 답하지 못했습니다 (${status})`, { temporary: true, retryAfterMs });
  const asksPassword = status === 403 && /type=["']?password/i.test(new TextDecoder().decode(bytes));
  if (asksPassword) return needsLogin();
  return new CrawlError('blocked', `사이트가 읽기를 막았습니다 (${status}). 웹 보기에서 직접 열어 주세요`);
}

/** 초로 적은 것과 날짜로 적은 것이 있다 */
function waitOf(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const ms = /^\d+$/.test(value.trim()) ? Number(value) * 1_000 : Date.parse(value) - Date.now();
  return Number.isNaN(ms) ? undefined : Math.max(0, ms);
}

export const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const stop = () => (clearTimeout(timer), reject(signal.reason));
    const timer = setTimeout(() => (signal.removeEventListener('abort', stop), resolve()), ms);
    signal.addEventListener('abort', stop, { once: true });
  });

/** 작게 눌러 보낸 큰 파일도 풀고 난 크기로 막는다 */
async function unzip(bytes: Uint8Array, maxBytes: number): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    size += next.value.length;
    if (size > maxBytes) {
      await reader.cancel();
      throw new CrawlError('too_large', '사이트 지도가 너무 큽니다');
    }
    chunks.push(next.value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}
