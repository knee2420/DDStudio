import type { AgentProvider } from 'agent-runtime';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPageSnapshot, createCompanionGuard, createWebCrawler, extractPage, memoryGrants } from 'web-crawler';
import { createNodeRequester } from 'web-crawler/node';
import { launchElectronWeb, openFakeWeb, type ElectronHost } from 'web-crawler/testkit';
import { acpProvider, agentKinds, pretendProvider } from './agents';
import { crawlKinds } from './crawlKinds';
import { openWorld, type WorldOptions } from './index';

export interface CrawlWorldOptions extends WorldOptions {
  /** 진짜 Electron으로 요청하고 그리고 로그인한다. 없으면 Node로 요청만 한다 */
  electron?: boolean;
  gapMs?: number;
  webAnswerMs?: number;
  /** 진짜 에이전트를 부르는 명령. 없으면 흉내를 쓴다 */
  agentCommand?: string;
}

/** 진짜 web-crawler와 agent-runtime을 등록한 세계 */
export async function openCrawlWorld({ electron = false, gapMs = 20, webAnswerMs, agentCommand, ...options }: CrawlWorldOptions = {}) {
  const web = await openFakeWeb({ agentName: 'DDStudio', answerMs: webAnswerMs });
  const host: ElectronHost | null = electron ? await launchElectronWeb({ trust: web.trusted, extract: extractPage, snapshot: buildPageSnapshot }) : null;
  const grants = memoryGrants();
  const companion = host?.companion ? createCompanionGuard(host.companion, { maxConcurrentTabs: 3, minGapMs: 150 }) : undefined;
  const crawler = createWebCrawler({
    agentName: 'DDStudio',
    request: host?.request ?? createNodeRequester({ allowInside: ({ origin }) => web.trusted.includes(origin), cookies: () => web.cookie }),
    browser: host?.browser,
    companion,
    grants,
    gapMs,
  });
  // 에이전트가 둘러볼 수 없는 빈 폴더에서 돌린다
  const desk = mkdtempSync(join(tmpdir(), 'background-tasks-agent-'));
  let command = agentCommand;
  const provider = (): AgentProvider => (command ? acpProvider(command, desk)() : pretendProvider());
  const world = await openWorld({ ...options, kinds: [...(options.kinds ?? []), ...crawlKinds(crawler), ...agentKinds(provider)] });
  return Object.assign(world, {
    web,
    grants,
    electron: host,
    useAgent: (next: string | undefined) => void (command = next),
    close: ((closeWorld) => async () => {
      await closeWorld();
      await Promise.all([web.close(), host?.close()]);
      rmSync(desk, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    })(world.close),
  });
}
export type CrawlWorld = Awaited<ReturnType<typeof openCrawlWorld>>;
