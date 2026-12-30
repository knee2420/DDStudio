import { TaskError, type TaskKind } from 'background-tasks';
import { crawl, CrawlError, readCrawlRequest, siteOf, type CrawlQuestion, type ExtractMode, type PageOutcome } from 'web-crawler/crawl';
import type { IWebCrawlerHostService } from '../../../../platform/webCrawler/common/webCrawler';
import { SavedPage, SCOPE_LABELS, WEB_CRAWL, WEB_PAGE, type CrawlInput, type CrawlResult } from '../common/webCrawl';

// 크롤러는 무엇을 읽을지와 지킬 것을 정한다. 함께 돌리고, 다시 하고, 되살리는 일은 뒤에서 도는 일이 맡는다.

interface PageInput {
  url: string;
  run: string;
  signedIn: boolean;
  extractMode?: ExtractMode;
}

const pathOf = (url: string) => {
  const { pathname, search } = new URL(url);
  return pathname + search;
};
const wording = (question: CrawlQuestion) => {
  const sites = question.sites.join(', ');
  if (question.kind !== 'consent') return `${sites}의 ${question.pages}쪽이 로그인해야 보입니다. 로그인할까요?`;
  return `${sites}을(를) 읽어도 될까요? (${question.moved ? '읽다가 옮겨 간 곳, ' : ''}${SCOPE_LABELS[question.scope]}, ${question.maxPages}쪽까지)`;
};
const toTaskError = (error: unknown) =>
  error instanceof CrawlError ? new TaskError(error.code, error.message, { temporary: error.temporary, retryAfterMs: error.retryAfterMs, detail: error.site && { site: error.site }, cause: error }) : error;

export function crawlKinds(web: IWebCrawlerHostService): TaskKind[] {
  const page: TaskKind<PageInput[], PageInput> = {
    name: WEB_PAGE,
    label: '웹 페이지',
    parse: (input) => input as PageInput[],
    split: (pages) => pages.map((one) => ({ key: one.url, label: pathOf(one.url), input: one, group: siteOf(one.url) })),
    uses: ['network'],
    // 한 사이트에는 하나씩, 그 사이트가 정한 간격으로
    group: { limit: 1, gapMs: (site) => web.gapMs(site) },
    retry: { times: 2, baseDelayMs: 1_000 },
    afterRestart: 'continue',
    timeoutMs: 60_000,
    async run({ url, run, signedIn, extractMode }, { signal, report }) {
      try {
        const crawler = await web.load();
        const { content, ...read } = await crawler.read(url, { run, signedIn, mode: 'background', extractMode, signal, onStep: (doing) => report({ doing }) });
        const saved = SavedPage.parse({ ...read, content: content.kind === 'text' ? content : { kind: 'file', name: content.name, mime: content.mime, base64: Buffer.from(content.bytes).toString('base64') } });
        const notes = [content.kind === 'text' ? `${content.markdown.length.toLocaleString()}자` : '파일', read.via === 'browser' && '그려서 읽음', read.signedIn && '내 계정'];
        return { summary: [read.title, ...notes].filter(Boolean).join(' · '), result: saved };
      } catch (error) {
        throw toTaskError(error);
      }
    },
  };

  const site: TaskKind<CrawlInput, CrawlInput> = {
    name: WEB_CRAWL,
    label: '웹 읽기',
    parse(input) {
      const { run = null, webOn = false } = input as Partial<CrawlInput>;
      try {
        // 막힌 곳을 다른 길로 읽지 않는다
        return { ...readCrawlRequest(input), mode: 'background', run, webOn };
      } catch (error) {
        throw toTaskError(error);
      }
    },
    split: (input) => [{ key: 'crawl', label: [...new Set(input.urls.map(siteOf))].join(', '), input }],
    uses: ['network'],
    afterRestart: 'continue',
    async run({ run, webOn, ...request }, { itemId, signal, submit, wait, ask, result, report }) {
      // 앱을 다시 켜도 같은 번호라 받아 둔 허락이 이어진다
      const permit = run ?? itemId;
      const { pages, left } = await crawl(await web.load(), request, {
        run: permit,
        signal,
        report,
        ask: (question) => (webOn && question.kind === 'consent' ? Promise.resolve({ allow: question.sites, always: false }) : ask(wording(question), question)),
        async readMany(urls, { round, signedIn }) {
          const input = urls.map((url): PageInput => ({ url, run: permit, signedIn, extractMode: request.extractMode }));
          const { id } = await submit({ kind: WEB_PAGE, title: `${round}번째 묶음`, input, as: `round-${round}` });
          const { items } = await wait(id);
          return Promise.all(
            items.map(async (item): Promise<PageOutcome> => {
              if (item.status !== 'done') return { url: item.key, ok: false, code: item.failure?.code ?? item.status, message: item.failure?.message ?? '멈췄습니다', site: (item.failure?.detail as { site?: string } | undefined)?.site };
              const { title, url: finalUrl, links } = SavedPage.parse(await result(item.id));
              return { url: item.key, ok: true, title, ref: item.id, finalUrl, links };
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
      return { summary: `${read.length}쪽 읽음${left > 0 ? `, 한도 때문에 ${left}쪽 남김` : ''}`, result: all, missing: failed.length > 0 ? failed.map(({ url, message }) => `${pathOf(url)} ${message}`).join(' / ') : undefined };
    },
  };
  return [site, page];
}
