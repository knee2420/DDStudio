import type { BrowserWindow, net, session, Session, WebContents } from 'electron';
import { CrawlError } from '../core/errors';
import type { FrameSnapshot, PageBrowser, Requester } from '../core/types';
import { ACCEPT, LANGUAGES, tooLarge } from '../net/nodeRequester';
import { insideAddress, isPublicAddress, nameToCheck } from '../net/publicAddress';

export interface ElectronWebOptions {
  /** 앱이 넘긴다. 이 패키지는 electron을 직접 가져오지 않는다. app ready 뒤에 부른다 */
  electron: { BrowserWindow: typeof BrowserWindow; net: typeof net; session: typeof session };
  /** 사용자가 로그인해 두는 저장소. 앱의 웹 보기와 같은 이름을 주면 거기서 한 로그인을 쓴다 */
  partition: string;
  /** 막지 않을 안쪽 주소. 시험용 서버에 쓴다 */
  allowInside?: (url: URL) => boolean;
}

export interface ElectronWeb {
  request: Requester;
  browser: PageBrowser;
  /** 로그인 창을 띄운다. 사용자가 창을 닫으면 끝난다. 비밀번호는 사이트로만 가고 앱은 보지 않는다 */
  openSignIn: (url: string, options?: { parent?: BrowserWindow; onOpen?: (window: BrowserWindow) => void }) => Promise<void>;
  /** 로그인해 둔 것을 지운다 */
  signOut: () => Promise<void>;
}

const ANSWER_MS = 20_000;
const DRAW_MS = 15_000;
/** 페이지가 멈춰 답하지 않을 때 더 기다려 주는 시간 */
const GRACE_MS = 3_000;
const SETTLE_MS = 300;
const SAFE = { sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false } as const;
const isWeb = (url: string) => /^https?:\/\//i.test(url);

/**
 * 앱에 든 크로미움으로 받고, 그리고, 로그인한다. 사용자가 따로 설치할 것은 없다.
 * 운영체제의 프록시와 인증서를 그대로 쓰므로 회사 안에서도 브라우저가 되면 이것도 된다.
 */
export function createElectronWeb({ electron, partition, allowInside = () => false }: ElectronWebOptions): ElectronWeb {
  const { BrowserWindow, net, session } = electron;
  /** 로그인하지 않은 것은 디스크에 남지 않는 다른 저장소를 쓴다 */
  const guest = session.fromPartition('web-crawler-guest');
  const mine = session.fromPartition(partition);
  const sessionOf = (signedIn: boolean) => (signedIn ? mine : guest);
  /** 그리는 중인 창마다, 다른 페이지로 가도 되는지 묻는 문 */
  const drawing = new Map<number, (url: string) => Promise<void>>();

  async function assertOutside(web: Session, address: string): Promise<void> {
    const url = new URL(address);
    if (allowInside(url)) return;
    const name = nameToCheck(url);
    // 프록시를 거치면 이름은 프록시가 푼다. 여기서는 풀리지 않을 수 있다
    if (name === null || (await web.resolveProxy(address)) !== 'DIRECT') return;
    const { endpoints } = await web.resolveHost(name).catch((error: unknown) => {
      throw new CrawlError('network', '사이트의 주소를 찾지 못했습니다', { temporary: true, cause: error });
    });
    if (endpoints.length === 0 || endpoints.some(({ address: found }) => !isPublicAddress(found))) throw insideAddress();
  }

  for (const web of [guest, mine]) {
    // 페이지가 부르는 그림과 자료도 안쪽을 엿보지 못한다. 우리가 그리는 창만 살피고 웹 보기는 건드리지 않는다
    web.webRequest.onBeforeRequest(({ webContentsId, url, resourceType }, answer) => {
      const enter = webContentsId === undefined ? undefined : drawing.get(webContentsId);
      if (!enter || !isWeb(url)) return answer({});
      (resourceType === 'mainFrame' ? enter(url) : assertOutside(web, url)).then(
        () => answer({}),
        () => answer({ cancel: true }),
      );
    });
  }

  const request: Requester = async (address, { signal, signedIn, userAgent, maxBytes }) => {
    const web = sessionOf(signedIn);
    signal.throwIfAborted();
    await assertOutside(web, address);
    return new Promise((resolve, reject) => {
      const call = net.request({ url: address, session: web, redirect: 'manual', credentials: signedIn ? 'include' : 'omit', useSessionCookies: signedIn });
      call.setHeader('Accept', ACCEPT);
      call.setHeader('Accept-Language', LANGUAGES);
      // 내 계정으로 읽을 때는 로그인한 브라우저와 같은 이름을 쓴다. 다르면 로그인이 풀리는 사이트가 있다
      if (!signedIn) call.setHeader('User-Agent', userAgent);
      let ended = false;
      const end = (then: () => void) => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
        then();
        call.abort();
      };
      const fail = (error: unknown) => end(() => reject(error));
      const onAbort = () => fail(signal.reason);
      const timer = setTimeout(() => fail(new CrawlError('timeout', '사이트가 답하지 않습니다', { temporary: true })), ANSWER_MS);
      signal.addEventListener('abort', onAbort, { once: true });
      const broken = (error: Error) => fail(new CrawlError('network', `사이트에 닿지 못했습니다: ${error.message}`, { temporary: true, cause: error }));
      call.on('error', broken);
      call.on('redirect', (status, _method, location) => end(() => resolve({ status, headers: { location }, bytes: new Uint8Array() })));
      call.on('login', (_info, answer) => answer());
      call.on('response', (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        const headers = Object.fromEntries(Object.entries(response.headers).map(([name, value]) => [name.toLowerCase(), String(value)]));
        response.on('error', broken);
        response.on('aborted', () => broken(new Error('받는 도중에 끊겼습니다')));
        response.on('data', (chunk) => {
          size += chunk.length;
          if (size > maxBytes) fail(tooLarge(maxBytes));
          else chunks.push(chunk);
        });
        response.on('end', () => end(() => resolve({ status: response.statusCode, headers, bytes: new Uint8Array(Buffer.concat(chunks)) })));
      });
      call.end();
    });
  };

  const browser: PageBrowser = {
    async render(address, { signal, signedIn, allow }) {
      signal.throwIfAborted();
      const web = sessionOf(signedIn);
      const window = new BrowserWindow({ show: false, width: 1280, height: 1600, webPreferences: { ...SAFE, session: web, backgroundThrottling: false, images: false } });
      const { webContents } = window;
      const { id } = webContents;
      webContents.setAudioMuted(true);
      webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      webContents.on('will-prevent-unload', (event) => event.preventDefault());
      const noDownload = (event: { preventDefault: () => void }, _item: unknown, from: WebContents) => from?.id === id && event.preventDefault();
      web.on('will-download', noDownload);
      let refusal: unknown;
      drawing.set(id, async (url) => {
        try {
          await assertOutside(web, url);
          await allow(url);
        } catch (error) {
          refusal ??= error;
          throw error;
        }
      });
      let status = 200;
      webContents.on('did-navigate', (_event, _url, code) => void (status = code));
      const stop = AbortSignal.any([signal, AbortSignal.timeout(DRAW_MS)]);
      const whenAborted = (by: AbortSignal, why = () => by.reason as unknown) => {
        const rejected = new Promise<never>((_, reject) => by.addEventListener('abort', () => reject(why()), { once: true }));
        rejected.catch(() => undefined);
        return rejected;
      };
      const hung = whenAborted(AbortSignal.timeout(DRAW_MS + GRACE_MS), () => new CrawlError('timeout', '페이지가 멈춰 읽지 못했습니다', { temporary: true }));
      const stopped = whenAborted(stop);
      const cancelled = whenAborted(signal);
      try {
        const loading = webContents.loadURL(address);
        loading.catch(() => undefined);
        await Promise.race([loading, stopped]).catch((error: unknown) => {
          if (refusal) throw refusal;
          signal.throwIfAborted();
          // 광고 하나가 끝나지 않아도 본문은 그려져 있을 수 있다
          if (!stop.aborted) throw new CrawlError('network', '페이지를 열지 못했습니다', { temporary: true, cause: error });
        });
        const html = await Promise.race([settledHtml(webContents, stop), hung, cancelled]);
        const frames = await collectChildFrames(webContents);
        if (refusal) throw refusal;
        signal.throwIfAborted();
        return { url: webContents.getURL(), status, html, ...(frames.length > 0 && { frames }) };
      } finally {
        drawing.delete(id);
        web.off('will-download', noDownload);
        window.destroy();
      }
    },
  };

  return {
    request,
    browser,
    async openSignIn(address, { parent, onOpen } = {}) {
      const window = new BrowserWindow({ width: 520, height: 760, parent, autoHideMenuBar: true, title: new URL(address).host, webPreferences: { ...SAFE, session: mine } });
      const { webContents } = window;
      // 어느 사이트에 비밀번호를 넣는지 늘 보이게 한다. 페이지가 제목을 바꾸지 못한다
      window.on('page-title-updated', (event) => event.preventDefault());
      webContents.on('did-navigate', (_event, url) => window.setTitle(`${new URL(url).protocol === 'https:' ? '' : '안전하지 않음 · '}${new URL(url).host}`));
      webContents.on('will-navigate', (event) => !isWeb(event.url) && event.preventDefault());
      webContents.setWindowOpenHandler(({ url }) => (isWeb(url) ? { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { ...SAFE, session: mine } } } : { action: 'deny' }));
      const closed = new Promise<void>((resolve) => window.once('closed', resolve));
      void webContents.loadURL(address).catch(() => undefined);
      onOpen?.(window);
      await closed;
      await mine.cookies.flushStore();
    },
    signOut: () => mine.clearStorageData(),
  };
}

/** 글이 더 늘지 않을 때까지 기다렸다가 그려진 모습을 가져온다 */
async function settledHtml(web: WebContents, stop: AbortSignal): Promise<string> {
  const run = (code: string) => web.executeJavaScriptInIsolatedWorld(999, [{ code }]);
  let last = -1;
  let same = 0;
  while (!stop.aborted && same < 2) {
    const size = Number(await run('document.body?.innerText.length ?? 0'));
    same = size === last && size > 0 ? same + 1 : 0;
    last = size;
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
  }
  return String(await run('document.documentElement.outerHTML'));
}

/** 중첩 iframe(네이버 블로그 mainFrame 등)의 본문 HTML을 함께 수집한다 */
export async function collectChildFrames(web: WebContents): Promise<FrameSnapshot[]> {
  const frames: FrameSnapshot[] = [];
  const main = web.mainFrame;
  if (!main) return frames;
  for (const frame of main.framesInSubtree) {
    if (frame === main) continue;
    const frameUrl = frame.url;
    if (!isWeb(frameUrl)) continue;
    try {
      const html = String(await frame.executeJavaScript('document.documentElement ? document.documentElement.outerHTML : ""'));
      if (html.trim().length > 0) frames.push({ url: frameUrl, html });
    } catch {
      // 파괴되었거나 접근할 수 없는 광고/교차출처 프레임은 건너뛴다
    }
  }
  return frames;
}
