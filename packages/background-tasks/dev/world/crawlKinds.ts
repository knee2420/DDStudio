import { crawl, CrawlError, readCrawlRequest, siteOf, type CrawlAnswer, type CrawlQuestion, type CrawlRequest, type ExtractMode, type PageOutcome, type WebCrawler } from 'web-crawler';
import { TaskError, type BackgroundTasks, type TaskKind } from '../../src/index';

// 진짜 web-crawler를 등록하는 본보기. 앱에서도 이 모양으로 잇는다.
// 크롤러는 무엇을 읽을지와 지킬 것을 정하고, 함께 돌리고 다시 하고 되살리는 일은 이 패키지가 한다.

export interface SavedPage {
  url: string;
  title: string;
  links: string[];
  signedIn: boolean;
  drawn: boolean;
  via: 'request' | 'browser' | 'companion';
  markdown: string;
  html: string;
}
export interface CrawlInput extends CrawlRequest {
  /** 허락을 함께 쓰는 일의 번호. 도구를 이은 쪽이 넣고, 에이전트가 고르지 못한다 */
  run: string | null;
}
export interface CrawlResult {
  pages: { ref: string; url: string; title: string }[];
  failed: { url: string; code: string; message: string }[];
  left: number;
}
interface PageInput {
  url: string;
  run: string;
  signedIn: boolean;
  companion?: boolean;
  extractMode?: ExtractMode;
}

const SCOPE = { page: '맡긴 주소만', section: '그 폴더 아래', site: '사이트 전체' };
const wording = (question: CrawlQuestion) =>
  question.kind === 'login'
    ? `${question.sites[0]}의 ${question.pages}쪽이 로그인해야 보입니다. 로그인할까요?`
    : question.kind === 'companion'
      ? `${question.sites[0]}의 ${question.pages}쪽이 막혔습니다(${question.reason}). 동승 브라우저로 이어서 읽을까요?`
      : `${question.sites.join(', ')}을(를) 읽어도 될까요? (${question.moved ? '옮겨 간 곳, ' : ''}${SCOPE[question.scope]}, ${question.maxPages}쪽까지)`;
const toTaskError = (error: unknown) =>
  error instanceof CrawlError ? new TaskError(error.code, error.message, { temporary: error.temporary, retryAfterMs: error.retryAfterMs, detail: error.site && { site: error.site }, cause: error }) : error;

export function crawlKinds(crawler: WebCrawler): TaskKind[] {
  const page: TaskKind<PageInput[], PageInput> = {
    name: 'web.page',
    label: '웹 페이지 한 쪽',
    parse: (input) => input as PageInput[],
    split: (pages) => pages.map((one) => ({ key: one.url, label: new URL(one.url).pathname, input: one, group: siteOf(one.url) })),
    uses: ['network'],
    // 한 사이트에는 하나씩, 그 사이트가 정한 간격으로
    group: { limit: 1, gapMs: (site) => crawler.gapMs(site) },
    retry: { times: 2, baseDelayMs: 200 },
    afterRestart: 'continue',
    timeoutMs: 60_000,
    async run({ url, run, signedIn, companion = false, extractMode = 'auto' }, { signal, report }) {
      const read = await crawler.read(url, {
        run,
        signedIn,
        mode: companion ? 'companion' : 'background',
        extractMode,
        signal,
        onStep: (doing) => report({ doing }),
      }).catch((error: unknown) => {
        throw toTaskError(error);
      });
      const { content } = read;
      const saved: SavedPage = {
        url: read.url,
        title: read.title,
        links: read.links,
        signedIn: read.signedIn,
        drawn: read.via === 'browser',
        via: read.via,
        markdown: content.kind === 'text' ? content.markdown : `(파일 ${content.name})`,
        html: content.kind === 'text' ? content.html : '',
      };
      return {
        summary: `${read.title} · ${content.kind === 'text' ? `${content.markdown.length.toLocaleString()}자` : '파일'}${read.via === 'companion' ? ' · 동승 브라우저' : saved.drawn ? ' · 그려서 읽음' : ''}${saved.signedIn ? ' · 내 계정' : ''}`,
        result: saved,
      };
    },
  };

  const site: TaskKind<CrawlInput, CrawlInput> = {
    name: 'web.crawl',
    label: '웹 모으기',
    parse: (input) => ({ ...readCrawlRequest(input), run: (input as Partial<CrawlInput>).run ?? null }),
    split: (input) => [{ key: 'crawl', label: [...new Set(input.urls.map(siteOf))].join(', '), input }],
    uses: ['network'],
    afterRestart: 'continue',
    async run({ run, ...request }, context) {
      const { itemId, signal, submit, wait, ask, result, report } = context;
      // 앱을 다시 켜도 같은 번호라 받아 둔 허락이 이어진다
      const permit = run ?? itemId;
      const refs = new Map<string, string>();
      const { pages, left } = await crawl(crawler, request, {
        run: permit,
        signal,
        report,
        ask: (question) => ask(wording(question), { ...question, run: permit }),
        async readMany(urls, { round, signedIn, companion }) {
          const job = await submit({
            kind: 'web.page',
            title: `${round}번째 묶음`,
            input: urls.map((url): PageInput => ({ url, run: permit, signedIn, companion, extractMode: request.extractMode })),
            as: `round-${round}`,
          });
          const done = await wait(job.id);
          return Promise.all(
            done.items.map(async (item): Promise<PageOutcome> => {
              if (item.status !== 'done') return { url: item.key, ok: false, code: item.failure?.code ?? item.status, message: item.failure?.message ?? '멈췄습니다', site: (item.failure?.detail as { site?: string } | undefined)?.site };
              const saved = (await result(item.id)) as SavedPage;
              refs.set(item.key, item.id);
              return { url: item.key, ok: true, title: saved.title, ref: item.id, finalUrl: saved.url, links: saved.links };
            }),
          );
        },
      }).catch((error: unknown) => {
        throw toTaskError(error);
      });
      const read = pages.filter((one) => one.ok);
      const failed = pages.filter((one) => !one.ok);
      const all: CrawlResult = { pages: read.map(({ ref, url, title }) => ({ ref, url, title })), failed: failed.map(({ url, code, message }) => ({ url, code, message })), left };
      if (read.length === 0) throw new TaskError(failed[0]?.code ?? 'empty', failed[0]?.message ?? '읽은 쪽이 없습니다', { detail: all });
      return { summary: `${read.length}쪽 읽음${left > 0 ? `, 한도 때문에 ${left}쪽 남김` : ''}`, result: all, missing: failed.length > 0 ? failed.map(({ url, message }) => `${new URL(url).pathname} ${message}`).join(' / ') : undefined };
    },
  };
  return [site, page];
}

interface Asked {
  jobId: string;
  itemId: string;
  detail: CrawlQuestion & { run: string };
}
/** 지금 사용자에게 물어볼 것. 여러 에이전트가 같은 것을 물으면 하나로 모은다 */
export function crawlQuestions(tasks: BackgroundTasks): (Asked & { itemIds: string[] })[] {
  const grouped = new Map<string, Asked & { itemIds: string[] }>();
  for (const job of tasks.list()) {
    if (job.kind !== 'web.crawl') continue;
    for (const item of job.items) {
      if (item.status !== 'asking') continue;
      const detail = item.questionDetail as Asked['detail'];
      const key = JSON.stringify([detail.run, detail.kind, detail.sites]);
      const same = grouped.get(key);
      if (same) same.itemIds.push(item.id);
      else grouped.set(key, { jobId: job.id, itemId: item.id, detail, itemIds: [item.id] });
    }
  }
  return [...grouped.values()];
}
/** 모아서 물은 것에는 한 번에 답한다 */
export function answerCrawl(tasks: BackgroundTasks, itemId: string, answer: CrawlAnswer): boolean {
  const asked = crawlQuestions(tasks).find(({ itemIds }) => itemIds.includes(itemId));
  return asked !== undefined && asked.itemIds.map((id) => tasks.answer(id, answer)).some(Boolean);
}
