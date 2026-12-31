import { createBirpc } from 'birpc';
import { app, BrowserWindow, net, session } from 'electron';
import { createElectronCompanion } from '../../electron/electronCompanion';
import { createElectronViewer } from '../../electron/electronViewer';
import { createElectronWeb } from '../../electron/electronWeb';
import { pack, type CallerFunctions, type HostFunctions } from './protocol';

// 앱의 본체를 대신하는 작은 Electron. 스토리북과 시험이 이것을 띄워 진짜 창과 요청을 쓴다.

app.setPath('userData', process.env['WEB_CRAWLER_DATA']!);
// 로그인 창을 닫아도 꺼지지 않는다
app.on('window-all-closed', () => undefined);
process.on('disconnect', () => app.exit(0));

void app.whenReady().then(() => {
  const trusted = new Set<string>();
  const running = new Map<string, AbortController>();
  const web = createElectronWeb({ electron: { BrowserWindow, net, session }, partition: 'persist:web', allowInside: (url) => trusted.has(url.origin) });
  // 본문 추출·스냅샷 생성은 호출자(Node/스토리북)에서 page 레이어로 수행한다 (testkit 경계 유지)
  const companion = createElectronCompanion({
    electron: { BrowserWindow, session },
    partition: 'persist:web',
    extract: ({ url }) => ({
      page: { url, title: url, author: null, published: null, links: [], notices: [], thin: false, content: { kind: 'text', markdown: '', html: '' } },
      asksPassword: false,
      subscribersOnly: false,
      challenge: false,
    }),
    snapshot: (_html, url) => ({ url, title: url, nodes: [], outline: '', redactedCount: 0 }),
  });

  const viewer = createElectronViewer({ electron: { BrowserWindow, session, net }, signedIn: async () => web.signedIn, reveal: (window) => (window.setOpacity(0), window.showInactive()), maxPages: 3, idleMs: Number(process.env['VIEWER_IDLE_MS'] ?? 60_000), allowInside: (url) => trusted.has(url.origin) });

  const during = async <T>(id: string, work: (signal: AbortSignal) => Promise<T>) => {
    const abort = new AbortController();
    running.set(id, abort);
    try {
      return await pack(() => work(abort.signal));
    } finally {
      running.delete(id);
    }
  };
  const functions: HostFunctions = {
    trust: (origins) => origins.forEach((origin) => trusted.add(origin)),
    request: (id, url, options) => during(id, async (signal) => {
      const { status, headers, bytes } = await web.request(url, { ...options, signal });
      return { status, headers, body: Buffer.from(bytes).toString('base64') };
    }),
    render: (id, url, signedIn) => during(id, (signal) => web.browser.render(url, {
      signal,
      signedIn,
      async allow(next) {
        if (!(await caller.allow(id, next))) throw new Error('갈 수 없는 곳입니다');
      },
    })),
    cancel: (id) => running.get(id)?.abort(new Error('멈췄습니다')),
    openSignIn: (url, autofill) => {
      if (autofill && !trusted.has(new URL(url).origin)) throw new Error('대신 로그인하는 것은 시험용 사이트에서만 됩니다');
      return web.openSignIn(url, {
        onOpen(window) {
          if (!autofill) return;
          window.hide();
          let sent = false;
          window.webContents.on('did-finish-load', () => {
            if (sent) return window.close();
            sent = true;
            void window.webContents.executeJavaScript(`document.querySelector('[name=id]').value = 'reader'; document.querySelector('[name=password]').value = 'sample'; document.querySelector('form').submit()`);
          });
        },
      });
    },
    signOut: web.signOut,
    versions: () => ({ electron: process.versions.electron, chrome: process.versions.chrome, path: process.env['PATH'] ?? '' }),
    companionStatus: () => companion.status(),
    companionListTabs: () => pack(() => companion.listTabs()),
    companionOpenTab: (url, options) => pack(() => companion.openTab(url, options)),
    companionCloseTab: (tabId) => pack(() => companion.closeTab(tabId)),
    companionReadTab: (tabId, includeFrames) =>
      pack(async () => {
        const read = await companion.readTab(tabId, { includeFrames });
        return { tabId: read.tabId, url: read.url, title: read.title, html: read.html, frames: read.frames };
      }),
    companionAct: (tabId, action) => pack(() => companion.act(tabId, action)),
    companionCapture: (tabId) =>
      pack(async () => {
        const img = await companion.capture(tabId);
        return { mime: img.mime, base64: Buffer.from(img.bytes).toString('base64') };
      }),
    companionReadNetwork: (tabId, limit) => pack(() => companion.readNetwork(tabId, { limit })),
    companionCloseAll: () => companion.closeAll(),
    viewerOpen: (id, url, options) => during(id, (signal) => viewer.open(url, { ...options, signal })),
    viewerShoot: (id, pageId, options) => during(id, async (signal) => {
      const { shots, ...rest } = await viewer.shoot(pageId, { ...options, signal });
      return { ...rest, shots: shots.map(({ bytes, ...shot }) => ({ ...shot, base64: Buffer.from(bytes).toString('base64') })) };
    }),
    viewerLook: (id, pageId, options) => during(id, (signal) => viewer.look(pageId, { ...options, signal })),
    viewerHtml: (id, pageId, options) => during(id, (signal) => viewer.html(pageId, { ...options, signal })),
    viewerAct: (id, pageId, act) => during(id, (signal) => viewer.act(pageId, act, { signal, async approve(target) { if (!(await caller.approve(id, target))) throw new Error('안 된다고 했습니다'); } })),
    viewerHandOver: (pageId) => pack(() => viewer.handOver(pageId)),
    viewerTakeBack: (id, pageId) => during(id, (signal) => viewer.takeBack(pageId, { signal })),
    viewerPdf: (id, pageId) => during(id, async (signal) => {
      const { page, bytes } = await viewer.pdf(pageId, { signal });
      return { page, base64: Buffer.from(bytes).toString('base64') };
    }),
    viewerFiles: (id, pageId, urls) => during(id, async (signal) => {
      const { files, ...rest } = await viewer.files(pageId, { signal, urls: urls ?? undefined });
      return { ...rest, files: files.map(({ bytes, ...file }) => ({ ...file, base64: Buffer.from(bytes).toString('base64') })) };
    }),
    inWindow: (address, script) => {
      const window = BrowserWindow.getAllWindows().find((each) => each.webContents.getURL().startsWith(address));
      if (!window || !trusted.has(new URL(address).origin)) throw new Error('시험용 사이트를 연 창이 없습니다');
      return window.webContents.executeJavaScript(script, true);
    },
    viewerPeek: (pageId, imageWidth) => pack(async () => {
      const seen = await viewer.peek(pageId, { imageWidth });
      if (!seen) return null;
      const { image, ...rest } = seen;
      return { ...rest, base64: image && Buffer.from(image).toString('base64') };
    }),
    viewerClose: (pageId) => viewer.close(pageId),
    viewerCloseAll: () => viewer.closeAll(),
    windows: () => BrowserWindow.getAllWindows().map((window) => ({ visible: window.isVisible(), focused: window.isFocused() })),
  };
  const caller = createBirpc<CallerFunctions, HostFunctions>(functions, { post: (data) => process.send!(data), on: (handler) => process.on('message', handler), timeout: 120_000 });
  process.send!({ ready: true });
});
