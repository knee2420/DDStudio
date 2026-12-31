import { createBirpc } from 'birpc';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import type {
  BrowserCompanion,
  CompanionStatus,
  Extracted,
  FrameSnapshot,
  PageBrowser,
  PageSnapshot,
  PageSource,
  Requester,
} from '../../core/types';
import type { ActTarget, PageViewer } from '../../core/viewer';
import { unpack, type CallerFunctions, type HostFunctions } from './protocol';

export interface LaunchElectronOptions {
  trust: string[];
  env?: Record<string, string>;
  extract?: (source: PageSource) => Promise<Extracted> | Extracted;
  snapshot?: (html: string, url: string, options?: { frames?: readonly FrameSnapshot[] }) => PageSnapshot;
}

export interface ElectronHost {
  request: Requester;
  browser: PageBrowser;
  companion: BrowserCompanion & { closeAll: () => Promise<void> };
  viewer: PageViewer;
  /** 떠 있는 창마다 사람에게 보이는지 */
  windows: () => Promise<{ visible: boolean; focused: boolean }[]>;
  /** 사람을 대신해 그 주소를 연 창에서 돌린다 */
  inWindow: (address: string, script: string) => Promise<unknown>;
  openSignIn: (url: string, options?: { autofill?: boolean }) => Promise<void>;
  signOut: () => Promise<void>;
  versions: () => Promise<{ electron: string; chrome: string; path: string }>;
  close: () => Promise<void>;
}

const fallbackExtract = ({ url }: PageSource): Extracted => ({
  page: { url, title: url, author: null, published: null, links: [], notices: [], thin: false, content: { kind: 'text', markdown: '', html: '' } },
  asksPassword: false,
  subscribersOnly: false,
  challenge: false,
});
const fallbackSnapshot = (_html: string, url: string): PageSnapshot => ({ url, title: url, nodes: [], outline: '', redactedCount: 0 });

/** 진짜 Electron을 따로 띄워 요청과 화면 그리기를 맡긴다. trust는 막지 않을 시험용 서버의 주소 */
export async function launchElectronWeb({ trust, env = {}, extract = fallbackExtract, snapshot = fallbackSnapshot }: LaunchElectronOptions): Promise<ElectronHost> {
  const dir = mkdtempSync(join(tmpdir(), 'web-crawler-electron-'));
  await build({
    configFile: false,
    logLevel: 'error',
    root: join(import.meta.dirname, '../../..'),
    build: { ssr: true, outDir: dir, emptyOutDir: false, rollupOptions: { input: { main: join(import.meta.dirname, 'main.ts') }, external: ['electron'], output: { entryFileNames: '[name].mjs' } } },
    ssr: { noExternal: ['birpc'] },
  });
  const program = createRequire(import.meta.url)('electron') as string;
  const { ELECTRON_RUN_AS_NODE: _, ...inherited } = process.env;
  const child = spawn(program, [join(dir, 'main.mjs')], { env: { ...inherited, ...env, WEB_CRAWLER_DATA: join(dir, 'user-data') }, stdio: ['ignore', 'ignore', 'pipe', 'ipc'], windowsHide: false });
  let errors = '';
  child.stderr!.on('data', (chunk: Buffer) => void (errors = (errors + chunk.toString()).slice(-2_000)));
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  child.once('error', () => undefined);

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Electron이 뜨지 않았습니다 ${errors}`)), 30_000);
    child.once('message', () => (clearTimeout(timer), resolve()));
    child.once('exit', (code) => (clearTimeout(timer), reject(new Error(`Electron이 꺼졌습니다 (${code}) ${errors}`))));
  });

  /** 그리는 중인 것마다, 옮겨 가도 되는지 묻는 문과 막은 까닭 */
  const gates = new Map<string, { allow: (url: string) => Promise<void>; refusal?: unknown }>();
  const approvals = new Map<string, (target: ActTarget) => Promise<void>>();
  const callers: CallerFunctions = {
    approve: async (id, target) => (approvals.get(id)?.(target) ?? Promise.reject()).then(() => true, () => false),
    async allow(id, url) {
      const gate = gates.get(id);
      try {
        await gate?.allow(url);
        return gate !== undefined;
      } catch (error) {
        gate!.refusal ??= error;
        return false;
      }
    },
  };
  const host = createBirpc<HostFunctions, CallerFunctions>(callers, { post: (data) => child.connected && child.send(data as object), on: (handler) => child.on('message', handler), timeout: -1 });
  void exited.then(() => host.$close(new Error('Electron이 꺼졌습니다')));

  let seq = 0;
  async function cancellable<T>(signal: AbortSignal, work: (id: string) => Promise<T>): Promise<T> {
    signal.throwIfAborted();
    const id = String((seq += 1));
    const cancel = () => void host.cancel(id);
    signal.addEventListener('abort', cancel, { once: true });
    try {
      return await work(id).catch((error: unknown) => {
        signal.throwIfAborted();
        throw error;
      });
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  }
  await host.trust(trust);
  let lastCompanionStatus: CompanionStatus = await host.companionStatus();
  const statusListeners = new Set<(status: CompanionStatus) => void>();
  const refreshStatus = async () => {
    lastCompanionStatus = await host.companionStatus();
    for (const listener of statusListeners) listener(lastCompanionStatus);
  };

  const companion: BrowserCompanion & { closeAll: () => Promise<void> } = {
    status: () => lastCompanionStatus,
    onStatus(listener) {
      statusListeners.add(listener);
      return () => void statusListeners.delete(listener);
    },
    listTabs: async () => unpack(await host.companionListTabs()),
    openTab: async (url, options) => {
      const tab = unpack(await host.companionOpenTab(url, options ? { background: options.background, tabGroup: options.tabGroup } : undefined));
      await refreshStatus();
      return tab;
    },
    closeTab: async (tabId) => {
      unpack(await host.companionCloseTab(tabId));
      await refreshStatus();
    },
    readTab: async (tabId, options = {}) => {
      const raw = unpack(await host.companionReadTab(tabId, options.includeFrames !== false));
      const mode = options.mode ?? 'auto';
      const extracted = await extract({ url: raw.url, mime: 'text/html', charset: 'utf-8', bytes: new TextEncoder().encode(raw.html), frames: raw.frames, mode });
      const snap = extracted.page.snapshot ?? snapshot(raw.html, raw.url, { frames: raw.frames });
      return { tabId: raw.tabId, url: raw.url, title: raw.title || extracted.page.title, html: raw.html, frames: raw.frames, extracted, snapshot: snap };
    },
    act: async (tabId, action) => unpack(await host.companionAct(tabId, action)),
    capture: async (tabId) => {
      const { mime, base64 } = unpack(await host.companionCapture(tabId));
      return { mime, bytes: new Uint8Array(Buffer.from(base64, 'base64')) };
    },
    readNetwork: async (tabId, options = {}) => unpack(await host.companionReadNetwork(tabId, options.limit)),
    closeAll: async () => {
      await host.companionCloseAll();
      await refreshStatus();
    },
  };

  return {
    request: (url, { signal, ...options }) =>
      cancellable(signal, async (id) => {
        const { body, ...rest } = unpack(await host.request(id, url, options));
        return { ...rest, bytes: new Uint8Array(Buffer.from(body, 'base64')) };
      }),
    browser: {
      render: (url, { signal, signedIn, allow }) =>
        cancellable(signal, async (id) => {
          const gate: { allow: typeof allow; refusal?: unknown } = { allow };
          gates.set(id, gate);
          try {
            const crossed = await host.render(id, url, signedIn);
            if (gate.refusal) throw gate.refusal;
            return unpack(crossed);
          } finally {
            gates.delete(id);
          }
        }),
    },
    companion,
    viewer: {
      open: (url, { signal, width, inside, signedIn, forHuman }) => cancellable(signal, async (id) => unpack(await host.viewerOpen(id, url, { width, inside, signedIn, forHuman }))),
      shoot: (pageId, { signal, ...options }) =>
        cancellable(signal, async (id) => {
          const { shots, ...rest } = unpack(await host.viewerShoot(id, pageId, options));
          return { ...rest, shots: shots.map(({ base64, ...shot }) => ({ ...shot, bytes: new Uint8Array(Buffer.from(base64, 'base64')) })) };
        }),
      look: (pageId, { signal, ...options }) => cancellable(signal, async (id) => unpack(await host.viewerLook(id, pageId, options))),
      html: (pageId, { signal, ...options }) => cancellable(signal, async (id) => unpack(await host.viewerHtml(id, pageId, options))),
      act: (pageId, act, { signal, approve }) =>
        cancellable(signal, async (id) => {
          approvals.set(id, (target) => approve(target, { pageId, url: '', title: '', status: 0, width: 0, viewHeight: 0, height: 0, signedIn: false }));
          try {
            return unpack(await host.viewerAct(id, pageId, act));
          } finally {
            approvals.delete(id);
          }
        }),
      handOver: async (pageId) => unpack(await host.viewerHandOver(pageId)),
      takeBack: (pageId, { signal }) => cancellable(signal, async (id) => unpack(await host.viewerTakeBack(id, pageId))),
      pdf: (pageId, { signal }) =>
        cancellable(signal, async (id) => {
          const { page, base64 } = unpack(await host.viewerPdf(id, pageId));
          return { page, bytes: new Uint8Array(Buffer.from(base64, 'base64')) };
        }),
      files: (pageId, { signal, urls }) =>
        cancellable(signal, async (id) => {
          const { files, ...rest } = unpack(await host.viewerFiles(id, pageId, urls));
          return { ...rest, files: files.map(({ base64, ...file }) => ({ ...file, bytes: new Uint8Array(Buffer.from(base64, 'base64')) })) };
        }),
      async peek(pageId, { imageWidth }) {
        const seen = unpack(await host.viewerPeek(pageId, imageWidth));
        if (!seen) return null;
        const { base64, ...rest } = seen;
        return { ...rest, image: base64 === null ? null : new Uint8Array(Buffer.from(base64, 'base64')) };
      },
      close: (pageId) => host.viewerClose(pageId),
      closeAll: () => host.viewerCloseAll(),
    },
    windows: () => host.windows(),
    inWindow: (address, script) => host.inWindow(address, script),
    openSignIn: (url, { autofill = false } = {}) => host.openSignIn(url, autofill),
    signOut: () => host.signOut(),
    versions: () => host.versions(),
    async close() {
      if (child.connected) child.disconnect();
      const timer = setTimeout(() => child.kill(), 3_000);
      await exited;
      clearTimeout(timer);
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}
