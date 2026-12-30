import { setTimeout as sleep } from 'node:timers/promises';
import { crawl, CrawlError, readCrawlRequest, siteOf, type CrawlQuestion, type PageOutcome, type PageRead, type WebCrawler } from '../src/index';

export interface RunnerHooks {
  signal?: AbortSignal;
  ask: (question: CrawlQuestion) => Promise<unknown> | unknown;
  onPage?: (outcome: PageOutcome, page: PageRead | null, options: { round: number; signedIn: boolean; companion?: boolean }) => void;
  onStep?: (url: string, step: string) => void;
  onProgress?: (progress: { doing: string; done: number; total: number }) => void;
}

/**
 * 이 스토리북에서만 쓰는 간단한 실행기. 사이트끼리는 함께, 한 사이트 안에서는 하나씩 읽는다.
 * 앱에서는 이 자리를 background-tasks가 맡는다.
 */
export async function runCrawl(crawler: WebCrawler, input: unknown, { signal = new AbortController().signal, ask, onPage = () => undefined, onStep = () => undefined, onProgress }: RunnerHooks) {
  const run = crypto.randomUUID();
  const request = readCrawlRequest(input);
  async function readOne(url: string, options: { round: number; signedIn: boolean; companion?: boolean }): Promise<PageOutcome> {
    for (let tries = 1; ; tries += 1) {
      try {
        const page = await crawler.read(url, {
          run,
          signedIn: options.signedIn,
          mode: options.companion ? 'companion' : 'background',
          extractMode: request.extractMode,
          signal,
          onStep: (step) => onStep(url, step),
        });
        const outcome: PageOutcome = { url, ok: true, title: page.title, ref: url, finalUrl: page.url, links: page.links };
        onPage(outcome, page, options);
        return outcome;
      } catch (error) {
        signal.throwIfAborted();
        if (!(error instanceof CrawlError)) throw error;
        if (error.temporary && tries < 3) {
          onStep(url, `${error.message}. 다시 합니다`);
          await sleep(error.retryAfterMs ?? 100 * tries, undefined, { signal });
          continue;
        }
        const outcome: PageOutcome = { url, ok: false, code: error.code, message: error.message, site: error.site };
        onPage(outcome, null, options);
        return outcome;
      }
    }
  }
  return crawl(crawler, request, {
    run,
    signal,
    ask: async (question) => ask(question),
    report: onProgress,
    async readMany(urls, options) {
      const sites = Map.groupBy(urls, siteOf);
      const results = await Promise.all(
        [...sites].map(async ([site, own]) => {
          const outcomes: PageOutcome[] = [];
          for (const url of own) {
            if (outcomes.length > 0) await sleep(crawler.gapMs(site), undefined, { signal });
            outcomes.push(await readOne(url, options));
          }
          return outcomes;
        }),
      );
      return results.flat();
    },
  });
}
