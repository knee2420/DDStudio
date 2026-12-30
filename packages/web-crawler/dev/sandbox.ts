import { resolve } from 'node:path';
import {
  buildPageSnapshot,
  cleanUrl,
  createCompanionGuard,
  createWebCrawler,
  DEFAULT_BLOCKED_SITES,
  extractPage,
  memoryGrants,
  siteOf,
  type BrowserCompanion,
  type CompanionAction,
  type CompanionActionResult,
  type CompanionStatus,
  type CrawlAnswer,
  type CrawlMode,
  type CrawlScope,
  type ExtractMode,
  type NetworkEntry,
} from '../src/index';
import { createCompanionBridge } from '../src/node';
import { launchElectronWeb, openFakeWeb } from '../src/testkit/index';
import {
  PRESETS,
  type CompanionApprovalView,
  type CompanionConsoleView,
  type CompanionReadView,
  type ConsoleView,
  type Method,
  type PageRow,
  type PageView,
  type RunView,
} from './consoleTypes';
import { runCrawl } from './runner';
import { runScenario } from './scenarioKit';
import { SCENARIOS } from './scenarios';

interface ApprovalSlot {
  view: CompanionApprovalView;
  resolve: (approved: boolean) => void;
}

async function openLab() {
  const web = await openFakeWeb({ agentName: 'DDStudio', answerMs: 120 });
  const electron = await launchElectronWeb({ trust: web.trusted, extract: extractPage, snapshot: buildPageSnapshot });
  const bridge = await createCompanionBridge({ port: 0, extract: extractPage, snapshot: buildPageSnapshot, tabGroup: 'Agent Tabs' });
  const { electron: version, chrome } = await electron.versions();
  const grants = memoryGrants();

  let source: 'electron' | 'extension' = 'electron';
  let autoApprove = false;
  let pendingApproval: ApprovalSlot | null = null;
  let approvalSeq = 0;

  const currentRaw = (): BrowserCompanion => (source === 'extension' ? bridge : electron.companion);
  const proxyCompanion: BrowserCompanion = {
    status: () => currentRaw().status(),
    onStatus: (listener: (status: CompanionStatus) => void) => {
      const offA = electron.companion.onStatus?.(listener);
      const offB = bridge.onStatus?.(listener);
      return () => {
        offA?.();
        offB?.();
      };
    },
    listTabs: (signal) => currentRaw().listTabs(signal),
    openTab: (url, opts) => currentRaw().openTab(url, opts),
    closeTab: (tabId, signal) => currentRaw().closeTab(tabId, signal),
    readTab: (tabId, opts) => currentRaw().readTab(tabId, opts),
    act: (tabId, action, signal) => currentRaw().act(tabId, action, signal),
    capture: (tabId, signal) => currentRaw().capture(tabId, signal),
    readNetwork: (tabId, opts) => currentRaw().readNetwork(tabId, opts),
  };

  const maxConcurrentTabs = 3;
  const minGapMs = 150;
  const guardedCompanion = createCompanionGuard(proxyCompanion, {
    blockedSites: DEFAULT_BLOCKED_SITES,
    maxConcurrentTabs,
    minGapMs,
    approveAction: async ({ tabId, url, action, reason }) => {
      if (autoApprove) return true;
      return new Promise<boolean>((resolveApproval) => {
        if (pendingApproval) pendingApproval.resolve(false);
        const id = `approval-${(approvalSeq += 1)}`;
        pendingApproval = { view: { id, tabId, url, action, reason }, resolve: resolveApproval };
      });
    },
  });

  const options = {
    agentName: 'DDStudio',
    request: electron.request,
    browser: electron.browser,
    companion: guardedCompanion,
    grants,
  };

  return {
    web,
    electron,
    bridge,
    grants,
    companion: guardedCompanion,
    extensionPath: resolve(import.meta.dirname, '../extension'),
    engine: `Electron ${version} · Chromium ${chrome}`,
    policyInfo: { blockedSites: DEFAULT_BLOCKED_SITES.map((pattern) => pattern.source), maxConcurrentTabs, minGapMs },
    getSource: () => source,
    setSource: (next: 'electron' | 'extension') => {
      source = next;
    },
    getAutoApprove: () => autoApprove,
    setAutoApprove: (next: boolean) => {
      autoApprove = next;
    },
    getPendingApproval: () => pendingApproval?.view ?? null,
    resolveApproval: (approved: boolean) => {
      const slot = pendingApproval;
      pendingApproval = null;
      slot?.resolve(approved);
    },
    /** 시험용 사이트에서만 빨리 읽는다 */
    fast: createWebCrawler({ ...options, gapMs: 300 }),
    real: createWebCrawler(options),
    close: async () => {
      if (pendingApproval) {
        pendingApproval.resolve(false);
        pendingApproval = null;
      }
      await Promise.all([bridge.close(), web.close(), electron.close()]);
    },
  };
}
type Lab = Awaited<ReturnType<typeof openLab>>;

const presetUrls = ({ web }: Lab): Record<string, string[]> => ({
  news: [web.news.url('/')],
  guide: [web.guide.url('/docs/start')],
  members: ['/reports/1', '/reports/2', '/reports/3', '/public'].map(web.members.url),
  mixed: [web.app.url('/'), web.old.url('/moved'), web.guide.url('/docs/use'), web.guide.url('/drafts/secret'), web.wall.url('/x'), web.old.url('/spy'), web.news.url('/articles/5')],
  portal: [web.portal.url('/search?q=%ED%81%B4%EB%9D%BC%EC%9A%B0%EB%93%9C+%EC%9A%94%EA%B8%88%EC%A0%9C')],
  blog: [web.blog.url('/post/101')],
  escalate: [web.wall.url('/protected')],
});

function createConsole() {
  let opening: Promise<Lab> | undefined;
  let run: RunView | null = null;
  let abort = new AbortController();
  let reply: ((answer: CrawlAnswer) => void) | undefined;
  const saved = new Map<string, PageView>();
  let lastAction: CompanionActionResult | null = null;
  let lastPage: CompanionReadView | null = null;
  let lastCaptureDataUrl: string | null = null;
  let lastNetwork: NetworkEntry[] = [];

  const lab = () => (opening ??= openLab());
  const view = async (): Promise<ConsoleView> => {
    const l = await lab();
    return {
      engine: l.engine,
      run,
      grants: await l.grants.list(),
      companionStatus: l.companion.status(),
      companionSource: l.getSource(),
      bridgePort: l.bridge.port,
      pairingCode: l.bridge.pairingCode(),
    };
  };

  const companionView = async (): Promise<CompanionConsoleView> => {
    const l = await lab();
    const tabs = l.companion.status().state === 'connected' ? await l.companion.listTabs().catch(() => []) : [];
    return {
      engine: l.engine,
      source: l.getSource(),
      status: l.companion.status(),
      bridgeStatus: l.bridge.status(),
      bridgePort: l.bridge.port,
      pairingCode: l.bridge.pairingCode(),
      extensionPath: l.extensionPath,
      tabs,
      policy: { ...l.policyInfo, autoApprove: l.getAutoApprove() },
      pendingApproval: l.getPendingApproval(),
      lastAction,
      lastPage,
      lastCaptureDataUrl,
      network: lastNetwork,
      quickUrls: [
        { label: '상호작용 대시보드 (폼·비밀번호·XHR)', url: l.web.app.url('/interactive') },
        { label: '중첩 iframe 블로그 (mainFrame)', url: l.web.blog.url('/post/101') },
        { label: '포털 검색·비교표', url: l.web.portal.url('/search?q=%ED%81%B4%EB%9D%BC%EC%9A%B0%EB%93%9C+%EC%9A%94%EA%B8%88%EC%A0%9C') },
        { label: '봇 차단 보호 보고서', url: l.web.wall.url('/protected') },
        { label: '민감 사이트 차단 시험 (ibk.co.kr)', url: 'https://ibk.co.kr/' },
      ],
    };
  };

  async function begin(title: string, urls: string[], scope: CrawlScope, maxPages: number, mode: CrawlMode = 'background', extractMode: ExtractMode = 'auto') {
    const { fast, real, web } = await lab();
    abort.abort(new Error('다른 것을 시작했습니다'));
    abort = new AbortController();
    const { signal } = abort;
    saved.clear();
    const mine: RunView = { title, status: 'running', doing: '시작하는 중', done: 0, total: 0, left: 0, mode, extractMode, question: null, pages: [] };
    run = mine;
    const row = (url: string, patch: Partial<PageRow>) => {
      let found = mine.pages.find((one) => one.url === url);
      if (!found) mine.pages.push((found = { url, state: 'reading', title: null, note: '', drawn: false, signedIn: false }));
      Object.assign(found, patch);
    };
    const crawler = urls.every((url) => web.trusted.includes(new URL(cleanUrl(url)).origin)) ? fast : real;
    void runCrawl(crawler, { urls, scope, maxPages, maxDepth: 2, mode, extractMode }, {
      signal,
      ask: (question) =>
        new Promise((resolveQuestion, reject) => {
          Object.assign(mine, { status: 'asking', question });
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
          reply = (answer) => {
            reply = undefined;
            Object.assign(mine, { status: 'running', question: null });
            resolveQuestion(answer);
          };
        }),
      onStep: (url, note) => row(url, { state: 'reading', note }),
      onPage(outcome, page) {
        if (!outcome.ok) return row(outcome.url, { state: 'failed', note: outcome.message });
        const { content } = page!;
        const structuredCount = (page!.structured?.items.length ?? 0) + (page!.structured?.tables.length ?? 0);
        row(outcome.url, {
          state: 'read',
          title: outcome.title,
          note: content.kind === 'text' ? `${content.markdown.length.toLocaleString()}자` : `파일 ${content.bytes.length.toLocaleString()}바이트`,
          via: page!.via,
          drawn: page!.via === 'browser',
          signedIn: page!.signedIn,
          frameCount: page!.frameCount ?? 0,
          structuredCount,
          redactedCount: page!.snapshot?.redactedCount ?? 0,
        });
        if (content.kind === 'text') {
          saved.set(outcome.url, {
            url: page!.url,
            title: outcome.title,
            html: content.html,
            markdown: content.markdown,
            via: page!.via,
            frameCount: page!.frameCount ?? 0,
            structured: page!.structured,
            snapshot: page!.snapshot,
          });
        }
      },
      onProgress: (progress) => Object.assign(mine, progress),
    }).then(
      ({ pages, left }) => {
        // 허락하지 않아 열지 않은 것도 까닭과 함께 보인다
        for (const page of pages) if (!page.ok) row(page.url, { state: 'failed', note: page.message });
        Object.assign(mine, { status: 'done', doing: '', left, done: pages.filter(({ ok }) => ok).length, total: pages.length });
      },
      (error: Error) => Object.assign(mine, { status: signal.aborted ? 'stopped' : 'broken', question: null, doing: signal.aborted ? '' : error.message }),
    );
  }

  return {
    async dispose() {
      abort.abort(new Error('닫습니다'));
      const last = opening;
      opening = undefined;
      run = null;
      await (await last)?.close();
    },
    handlers: {
      view,
      async start({ id, url, scope = 'page', maxPages = 20, mode, extractMode }: { id?: string; url?: string; scope?: CrawlScope; maxPages?: number; mode?: CrawlMode; extractMode?: ExtractMode }) {
        const preset = PRESETS.find((one) => one.id === id);
        if (preset) {
          await begin(preset.title, presetUrls(await lab())[preset.id]!, preset.scope, 20, mode ?? preset.mode ?? 'background', extractMode ?? preset.extractMode ?? 'auto');
        } else {
          await begin(siteOf(cleanUrl(url ?? '')), [url!], scope, maxPages, mode ?? 'auto', extractMode ?? 'auto');
        }
        return view();
      },
      answer: (answer: CrawlAnswer) => (reply?.(answer), view()),
      async signIn({ autofill = false }: { autofill?: boolean }) {
        const { electron } = await lab();
        if (run?.question?.kind === 'login') await electron.openSignIn(run.question.url, { autofill });
        return view();
      },
      stop: () => (abort.abort(new Error('멈췄습니다')), view()),
      page: ({ url }: { url: string }) => saved.get(url) ?? null,
      async revoke({ site }: { site: string }) {
        await (await lab()).grants.remove(site);
        return view();
      },
      async reset() {
        abort.abort(new Error('처음부터'));
        run = null;
        lastAction = null;
        lastPage = null;
        lastCaptureDataUrl = null;
        lastNetwork = [];
        const l = await lab();
        l.resolveApproval(false);
        for (const { site } of await l.grants.list()) await l.grants.remove(site);
        await l.electron.signOut();
        await l.electron.companion.closeAll();
        return view();
      },
      companionView,
      async companionSwitch({ source }: { source: 'electron' | 'extension' }) {
        const l = await lab();
        l.setSource(source);
        return companionView();
      },
      async companionRotateCode() {
        const l = await lab();
        l.bridge.rotatePairingCode();
        return companionView();
      },
      async companionDisconnect() {
        const l = await lab();
        l.bridge.disconnect();
        await l.electron.companion.closeAll();
        lastPage = null;
        lastCaptureDataUrl = null;
        lastNetwork = [];
        return companionView();
      },
      async companionAutoApprove({ enabled }: { enabled: boolean }) {
        const l = await lab();
        l.setAutoApprove(Boolean(enabled));
        return companionView();
      },
      async companionOpen({ url }: { url: string }) {
        const l = await lab();
        const tab = await l.companion.openTab(url, { background: true });
        const seen = await l.companion.readTab(tab.tabId, { mode: 'auto', includeFrames: true });
        const { content } = seen.extracted.page;
        lastPage = {
          tabId: seen.tabId,
          url: seen.url,
          title: seen.title,
          markdown: content.kind === 'text' ? content.markdown : '',
          html: content.kind === 'text' ? content.html : '',
          frameCount: seen.frames.length,
          structured: seen.extracted.page.structured,
          snapshot: seen.snapshot,
        };
        lastNetwork = await l.companion.readNetwork(tab.tabId, { limit: 40 }).catch(() => []);
        return companionView();
      },
      async companionClose({ tabId }: { tabId: string }) {
        const l = await lab();
        await l.companion.closeTab(tabId);
        if (lastPage?.tabId === tabId) lastPage = null;
        return companionView();
      },
      async companionRead({ tabId, mode = 'auto' }: { tabId: string; mode?: ExtractMode }) {
        const l = await lab();
        const seen = await l.companion.readTab(tabId, { mode, includeFrames: true });
        const { content } = seen.extracted.page;
        lastPage = {
          tabId: seen.tabId,
          url: seen.url,
          title: seen.title,
          markdown: content.kind === 'text' ? content.markdown : '',
          html: content.kind === 'text' ? content.html : '',
          frameCount: seen.frames.length,
          structured: seen.extracted.page.structured,
          snapshot: seen.snapshot,
        };
        return companionView();
      },
      async companionAct({ tabId, action }: { tabId: string; action: CompanionAction }) {
        const l = await lab();
        // 쓰기 동작은 UI 승인 배너를 통해 비동기로 완료될 수 있으므로, 백그라운드에서 실행 후 결과를 반영한다
        void l.companion.act(tabId, action).then(async (result) => {
          lastAction = result;
          if (result.ok) {
            const seen = await l.companion.readTab(tabId, { mode: 'auto', includeFrames: true }).catch(() => null);
            if (seen) {
              const { content } = seen.extracted.page;
              lastPage = {
                tabId: seen.tabId,
                url: seen.url,
                title: seen.title,
                markdown: content.kind === 'text' ? content.markdown : '',
                html: content.kind === 'text' ? content.html : '',
                frameCount: seen.frames.length,
                structured: seen.extracted.page.structured,
                snapshot: seen.snapshot,
              };
            }
            lastNetwork = await l.companion.readNetwork(tabId, { limit: 40 }).catch(() => []);
          }
        }).catch((error: unknown) => {
          lastAction = { ok: false, code: 'action_denied', message: error instanceof Error ? error.message : String(error) };
        });
        // 동기/자동 승인 케이스에서는 잠시 기다려 즉시 결과를 반환한다
        await new Promise((r) => setTimeout(r, 80));
        return companionView();
      },
      async companionApprove({ approved }: { approved: boolean }) {
        const l = await lab();
        l.resolveApproval(Boolean(approved));
        await new Promise((r) => setTimeout(r, 350));
        return companionView();
      },
      async companionCapture({ tabId }: { tabId: string }) {
        const l = await lab();
        const img = await l.companion.capture(tabId);
        lastCaptureDataUrl = `data:${img.mime};base64,${Buffer.from(img.bytes).toString('base64')}`;
        return companionView();
      },
      async companionNetwork({ tabId }: { tabId: string }) {
        const l = await lab();
        lastNetwork = await l.companion.readNetwork(tabId, { limit: 40 });
        return companionView();
      },
    },
  };
}

/** 화면이 부르는 기능. 이름은 METHODS와 같다 */
export function createSandbox() {
  const { dispose, handlers } = createConsole();
  return {
    dispose,
    handlers: {
      ...handlers,
      scenarios: () => SCENARIOS.map(({ run: _run, electron: _electron, ...info }) => info),
      runScenario: ({ id }: { id: string }) => {
        const scenario = SCENARIOS.find((one) => one.id === id);
        if (!scenario) throw new Error(`모르는 시험: ${id}`);
        return runScenario(scenario);
      },
    } satisfies Record<Method, unknown>,
  };
}
