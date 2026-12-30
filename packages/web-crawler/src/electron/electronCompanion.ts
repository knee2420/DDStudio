import type { BrowserWindow, session } from 'electron';
import { CrawlError } from '../core/errors';
import type {
  BrowserCompanion,
  CompanionAction,
  CompanionActionResult,
  CompanionPage,
  CompanionStatus,
  CompanionTab,
  ExtractMode,
  Extracted,
  FrameSnapshot,
  NetworkEntry,
  PageSnapshot,
  PageSource,
} from '../core/types';
import { collectChildFrames } from './electronWeb';

export interface ElectronCompanionOptions {
  electron: { BrowserWindow: typeof BrowserWindow; session: typeof session };
  partition: string;
  extract: (source: PageSource) => Promise<Extracted> | Extracted;
  snapshot: (html: string, url: string, options?: { frames?: readonly FrameSnapshot[] }) => PageSnapshot;
  tabGroup?: string;
  /** 디버깅 시 창을 화면에 표시할지 (기본 false: 숨김 창) */
  visible?: boolean;
}

interface ManagedTab {
  tabId: string;
  window: BrowserWindow;
  group: string | null;
  network: NetworkEntry[];
  pendingReq: Map<string, { url: string; method: string; resourceType: string; startedAt: number }>;
}

const SAFE = { sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false } as const;
const MAX_NETWORK_LOG = 100;

/**
 * Electron 내장 Chromium + `webContents.debugger`(CDP) 기반 `BrowserCompanion`.
 * Chrome 확장이 설치되지 않은 환경에서도 `claude-in-chrome`과 동일한 탭 제어·접근성 스냅샷·중첩 iframe·네트워크 감시·스크린샷을 제공한다.
 */
export function createElectronCompanion(options: ElectronCompanionOptions): BrowserCompanion & { closeAll: () => Promise<void> } {
  const { electron, partition, extract, snapshot, tabGroup = 'Embedded Browser', visible = false } = options;
  const { BrowserWindow, session } = electron;
  const webSession = session.fromPartition(partition);
  const tabs = new Map<string, ManagedTab>();
  const listeners = new Set<(status: CompanionStatus) => void>();
  let seq = 0;

  const currentStatus = (): CompanionStatus => ({
    state: 'connected',
    browser: `Electron Chromium`,
    profile: partition,
    protocolVersion: 1,
    tabGroup,
    tabsCount: tabs.size,
  });
  const notify = () => {
    const next = currentStatus();
    for (const listener of listeners) listener(next);
  };

  const getTab = (tabId: string): ManagedTab => {
    const found = tabs.get(tabId);
    if (!found || found.window.isDestroyed()) {
      tabs.delete(tabId);
      throw new CrawlError('not_found', `열려 있지 않은 동승 탭입니다: ${tabId}`);
    }
    return found;
  };

  const attachNetworkMonitor = (entry: ManagedTab) => {
    const { webContents } = entry.window;
    try {
      webContents.debugger.attach('1.3');
      void webContents.debugger.sendCommand('Network.enable').catch(() => undefined);
      webContents.debugger.on('message', (_event, method, params: Record<string, unknown>) => {
        if (method === 'Network.requestWillBeSent') {
          const requestId = String(params['requestId'] ?? '');
          const req = (params['request'] ?? {}) as { url?: string; method?: string };
          if (requestId && req.url) {
            entry.pendingReq.set(requestId, {
              url: req.url,
              method: req.method ?? 'GET',
              resourceType: String(params['type'] ?? 'Other'),
              startedAt: Date.now(),
            });
          }
        } else if (method === 'Network.responseReceived') {
          const requestId = String(params['requestId'] ?? '');
          const res = (params['response'] ?? {}) as { url?: string; status?: number; mimeType?: string };
          const started = entry.pendingReq.get(requestId);
          entry.pendingReq.delete(requestId);
          entry.network.push({
            url: res.url ?? started?.url ?? '',
            method: started?.method ?? 'GET',
            status: typeof res.status === 'number' ? res.status : null,
            resourceType: started?.resourceType ?? String(params['type'] ?? 'Other'),
            contentType: res.mimeType ?? null,
            durationMs: started ? Date.now() - started.startedAt : null,
          });
          if (entry.network.length > MAX_NETWORK_LOG) entry.network.shift();
        }
      });
    } catch {
      // 이미 연결되었거나 디버거 불가 시 무시
    }
  };

  const waitForLoad = (win: BrowserWindow, timeoutMs = 15_000) =>
    new Promise<void>((resolve) => {
      if (win.isDestroyed()) return resolve();
      const done = () => {
        clearTimeout(timer);
        win.webContents.off('did-finish-load', done);
        win.webContents.off('did-fail-load', done);
        setTimeout(resolve, 250);
      };
      const timer = setTimeout(done, timeoutMs);
      win.webContents.once('did-finish-load', done);
      win.webContents.once('did-fail-load', done);
    });

  return {
    status: currentStatus,
    onStatus(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    async listTabs(): Promise<CompanionTab[]> {
      const list: CompanionTab[] = [];
      for (const [tabId, entry] of tabs) {
        if (entry.window.isDestroyed()) {
          tabs.delete(tabId);
          continue;
        }
        list.push({
          tabId,
          url: entry.window.webContents.getURL(),
          title: entry.window.webContents.getTitle() || entry.window.webContents.getURL(),
          active: entry.window.isFocused(),
          group: entry.group,
        });
      }
      return list;
    },

    async openTab(url: string, opts = {}): Promise<CompanionTab> {
      const tabId = `electron-tab-${(seq += 1)}`;
      const window = new BrowserWindow({
        show: visible && !opts.background,
        width: 1280,
        height: 900,
        webPreferences: { ...SAFE, session: webSession, backgroundThrottling: false },
      });
      window.webContents.setAudioMuted(true);
      window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      const entry: ManagedTab = { tabId, window, group: opts.tabGroup ?? tabGroup, network: [], pendingReq: new Map() };
      tabs.set(tabId, entry);
      window.once('closed', () => {
        tabs.delete(tabId);
        notify();
      });
      attachNetworkMonitor(entry);
      const loaded = waitForLoad(window);
      await window.webContents.loadURL(url).catch(() => undefined);
      await loaded;
      notify();
      return {
        tabId,
        url: window.webContents.getURL(),
        title: window.webContents.getTitle() || url,
        active: !opts.background,
        group: entry.group,
      };
    },

    async closeTab(tabId: string): Promise<void> {
      const entry = tabs.get(tabId);
      tabs.delete(tabId);
      if (entry && !entry.window.isDestroyed()) {
        try {
          if (entry.window.webContents.debugger.isAttached()) entry.window.webContents.debugger.detach();
        } catch {
          // 무시
        }
        entry.window.destroy();
      }
      notify();
    },

    async readTab(tabId: string, opts = {}): Promise<CompanionPage> {
      const entry = getTab(tabId);
      const { webContents } = entry.window;
      const mode: ExtractMode = opts.mode ?? 'auto';
      const url = webContents.getURL();
      const title = webContents.getTitle() || url;
      const html = String(await webContents.executeJavaScriptInIsolatedWorld(999, [{ code: 'document.documentElement ? document.documentElement.outerHTML : ""' }]));
      const frames: FrameSnapshot[] = opts.includeFrames === false ? [] : await collectChildFrames(webContents);
      const extracted = await extract({ url, mime: 'text/html', charset: 'utf-8', bytes: new TextEncoder().encode(html), frames, mode });
      const snap = extracted.page.snapshot ?? snapshot(html, url, { frames });
      return { tabId, url, title: title || extracted.page.title, html, frames, extracted, snapshot: snap };
    },

    async act(tabId: string, action: CompanionAction): Promise<CompanionActionResult> {
      const entry = getTab(tabId);
      const { webContents } = entry.window;
      const runJs = (code: string) => webContents.executeJavaScriptInIsolatedWorld(999, [{ code }]);
      try {
        if (action.kind === 'navigate') {
          const loaded = waitForLoad(entry.window);
          await webContents.loadURL(action.url);
          await loaded;
          return { ok: true, url: webContents.getURL(), title: webContents.getTitle() };
        }
        if (action.kind === 'wait') {
          await new Promise((resolve) => setTimeout(resolve, Math.min(10_000, Math.max(0, action.ms))));
          return { ok: true, url: webContents.getURL(), title: webContents.getTitle() };
        }
        if (action.kind === 'scroll') {
          const amount = action.amount ?? 600;
          const expr =
            action.direction === 'top'
              ? 'window.scrollTo(0, 0)'
              : action.direction === 'bottom'
                ? 'window.scrollTo(0, document.body.scrollHeight)'
                : `window.scrollBy(0, ${action.direction === 'down' ? amount : -amount})`;
          await runJs(expr);
          return { ok: true, url: webContents.getURL(), title: webContents.getTitle() };
        }
        if (action.kind === 'press') {
          webContents.sendInputEvent({ type: 'keyDown', keyCode: action.key });
          webContents.sendInputEvent({ type: 'keyUp', keyCode: action.key });
          await new Promise((resolve) => setTimeout(resolve, 150));
          return { ok: true, url: webContents.getURL(), title: webContents.getTitle() };
        }
        if (action.kind === 'click') {
          if (!action.selector) return { ok: false, code: 'bad_address', message: '클릭할 요소(selector 또는 ref)가 필요합니다' };
          const ok = await runJs(`(() => { const el = document.querySelector(${JSON.stringify(action.selector)}); if (!el) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true; })()`);
          if (!ok) return { ok: false, code: 'not_found', message: `요소를 찾지 못했습니다: ${action.selector}` };
          await new Promise((resolve) => setTimeout(resolve, 250));
          return { ok: true, url: webContents.getURL(), title: webContents.getTitle() };
        }
        if (action.kind === 'type') {
          if (!action.selector) return { ok: false, code: 'bad_address', message: '입력할 요소(selector 또는 ref)가 필요합니다' };
          const ok = await runJs(
            `(() => {
              const el = document.querySelector(${JSON.stringify(action.selector)});
              if (!el) return false;
              el.focus();
              if (${Boolean(action.clear)}) el.value = '';
              el.value = (${Boolean(action.clear)} ? '' : (el.value || '')) + ${JSON.stringify(action.text)};
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
              if (${Boolean(action.submit)} && el.form) el.form.requestSubmit ? el.form.requestSubmit() : el.form.submit();
              return true;
            })()`,
          );
          if (!ok) return { ok: false, code: 'not_found', message: `입력 칸을 찾지 못했습니다: ${action.selector}` };
          await new Promise((resolve) => setTimeout(resolve, 250));
          return { ok: true, url: webContents.getURL(), title: webContents.getTitle() };
        }
        if (action.kind === 'evaluate') {
          const value = await webContents.executeJavaScript(action.script);
          return { ok: true, url: webContents.getURL(), title: webContents.getTitle(), value };
        }
        return { ok: false, code: 'bad_address', message: '알 수 없는 동작입니다' };
      } catch (error) {
        return { ok: false, code: 'network', message: error instanceof Error ? error.message : String(error) };
      }
    },

    async capture(tabId: string): Promise<{ mime: 'image/png'; bytes: Uint8Array }> {
      const entry = getTab(tabId);
      const image = await entry.window.webContents.capturePage();
      return { mime: 'image/png', bytes: new Uint8Array(image.toPNG()) };
    },

    async readNetwork(tabId: string, opts = {}): Promise<NetworkEntry[]> {
      const entry = getTab(tabId);
      const limit = opts.limit ?? 50;
      return entry.network.slice(-limit);
    },

    async closeAll() {
      for (const tabId of [...tabs.keys()]) await this.closeTab(tabId);
    },
  };
}
