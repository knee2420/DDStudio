import {
  buildPageSnapshot,
  createWebCrawler,
  CrawlError,
  extractPage,
  memoryGrants,
  type CrawlQuestion,
  type ExtractMode,
  type PageOutcome,
  type PageRead,
  type Requester,
  type WebCrawler,
  type WebCrawlerOptions,
} from '../src/index';
import { createNodeRequester } from '../src/node';
import { launchElectronWeb, openFakeWeb, type ElectronHost, type FakeWeb } from '../src/testkit/index';
import { runCrawl } from './runner';
import type { Check, ScenarioInfo, ScenarioResult } from './scenarioTypes';

export interface Lab {
  web: FakeWeb;
  crawler: WebCrawler;
  /** 스스로 답하는 사용자. 무엇을 물었는지 남는다 */
  crawl: (input: unknown, answer?: (question: CrawlQuestion) => unknown) => Promise<{ pages: PageOutcome[]; left: number; read: PageRead[]; questions: CrawlQuestion[] }>;
  read: (url: string, signedIn?: boolean, options?: { mode?: 'auto' | 'background' | 'companion'; extractMode?: ExtractMode }) => Promise<PageRead>;
  electron: ElectronHost;
}
export interface Tools {
  check: (expected: string, pass: boolean, actual: unknown) => void;
  note: (text: string) => void;
  lab: (options?: Partial<WebCrawlerOptions>) => Promise<Lab>;
}
export interface Scenario extends ScenarioInfo {
  /** 진짜 Electron 창이 있어야 하는 시험 */
  electron?: boolean;
  run: (tools: Tools) => Promise<void>;
}

export const yesToAll = (question: CrawlQuestion) => ({ allow: question.sites, always: false });
export const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => '읽음',
    (error: unknown) => (error instanceof CrawlError ? error.code : String(error)),
  );
export const tally = (pages: readonly PageOutcome[]) => {
  const failed = Map.groupBy(pages.filter((page) => !page.ok), (page) => page.code);
  return [`읽음 ${pages.filter(({ ok }) => ok).length}`, ...[...failed].map(([code, list]) => `${code} ${list.length}`)].join(' · ');
};

export async function runScenario(scenario: Scenario): Promise<ScenarioResult> {
  const checks: Check[] = [];
  const events: string[] = [];
  const closers: (() => Promise<void>)[] = [];
  const started = Date.now();
  const note = (text: string) => void events.push(`${String(Date.now() - started).padStart(5)}ms  ${text}`);
  try {
    await scenario.run({
      note,
      check: (expected, pass, actual) => void checks.push({ expected, pass, actual: String(actual) }),
      async lab(options = {}) {
        const web = await openFakeWeb({ agentName: 'DDStudio' });
        closers.push(web.close);
        const electron = scenario.electron ? await launchElectronWeb({ trust: web.trusted, extract: extractPage, snapshot: buildPageSnapshot }) : undefined;
        if (electron) closers.unshift(electron.close);
        const request: Requester = electron?.request ?? createNodeRequester({ allowInside: ({ origin }) => web.trusted.includes(origin), cookies: () => web.cookie });
        const crawler = createWebCrawler({
          agentName: 'DDStudio',
          gapMs: 20,
          request,
          browser: electron?.browser,
          companion: electron?.companion,
          ...options,
          grants: options.grants ?? memoryGrants(),
        });
        return {
          web,
          crawler,
          get electron() {
            if (!electron) throw new Error('이 시험은 Electron을 띄우지 않습니다');
            return electron;
          },
          read: (url, signedIn = false, extra = {}) => crawler.read(url, { signedIn, ...extra, signal: AbortSignal.timeout(30_000) }),
          async crawl(input, answer = yesToAll) {
            const read: PageRead[] = [];
            const questions: CrawlQuestion[] = [];
            const report = await runCrawl(crawler, input, {
              ask: async (question) => {
                questions.push(question);
                note(`물음: ${question.kind} ${question.sites.join(', ')}`);
                return answer(question);
              },
              onPage: (outcome, page) => {
                if (page) read.push(page);
                note(`${outcome.url} ${outcome.ok ? '읽음' : outcome.code}`);
              },
            });
            return { ...report, read, questions };
          },
        };
      },
    });
  } catch (error) {
    checks.push({ expected: '시험이 끝까지 진행된다', pass: false, actual: error instanceof Error ? (error.stack ?? error.message) : String(error) });
  }
  const ms = Date.now() - started;
  for (const close of closers) await close();
  return { id: scenario.id, pass: checks.length > 0 && checks.every((check) => check.pass), ms, checks, events };
}
