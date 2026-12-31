import type { BrowserWindow, NativeImage, net, OnBeforeRequestListenerDetails, Session, session, WebContents } from 'electron';
import { CHANGES_SOMETHING, cleanUrl, looksLikeSignIn } from '../core/address';
import { CHALLENGE } from '../core/challenge';
import { isBlockedSite } from '../core/companion';
import { CrawlError } from '../core/errors';
import { bundlePage, fileNameOf, type Download } from '../core/savedPage';
import type { ActTarget, PageAct, PageFile, PageGlimpse, PageShot, PageTouch, PageViewer, PressKey, SavedPageFiles, ViewedPage } from '../core/viewer';
import { aim, choose, focusOn, hush, ready, type Aimed, type AimGiven } from './actScripts';
import type { SignedInWeb } from './electronWeb';
import { requestWith } from './netRequest';
import { createOutsideGate, isWeb, SAFE, titleFor } from './outside';
import { copyPage, locate, look, measure, readHtml, type Measured } from './pageScripts';

export type ViewerStep = 'wait' | 'window' | 'load' | 'arrive' | 'settle' | 'photo' | 'encode' | 'read';

export interface ElectronViewerOptions {
  electron: { BrowserWindow: typeof BrowserWindow; session: typeof session; net: typeof net };
  /** 이 창들만 쓰는 저장소. 사람이 로그인해 둔 것과 섞이지 않게 다른 이름을 준다. 다 닫으면 비운다 */
  partition?: string;
  /** 함께 열어 둘 수 있는 창 */
  maxPages?: number;
  /** 이만큼 쓰지 않으면 닫는다 */
  idleMs?: number;
  /** 언제나 막지 않을 안쪽 주소. 시험용 서버에 쓴다 */
  allowInside?: (url: URL) => boolean;
  /** 사용자가 로그인해 둔 저장소. 주지 않으면 `signedIn`으로 열 수 없다 */
  signedIn?: () => Promise<SignedInWeb>;
  /** 단계마다 걸린 시간(ms). 부탁한 쪽의 흐름 안에서 부른다. `wait`는 앞의 일이 끝나기를 기다린 것 */
  onStep?: (step: ViewerStep, ms: number) => void;
  /** 사람에게 넘길 때 창을 보이는 법 */
  reveal?: (window: BrowserWindow) => void;
}

interface OpenPage {
  readonly pageId: string;
  readonly window: BrowserWindow;
  /** 사람이 직접 준 안쪽 서버의 이름 */
  readonly inside: string | null;
  readonly web: Session;
  /** 내 계정으로 연 것이거나, 사람이 넘겨받아 로그인했을 수 있는 것 */
  personal: boolean;
  /** 사람이 쓰고 있는지 */
  held: boolean;
  width: number;
  /** 에이전트가 누른 뒤인지. `asked`면 사람이 보내도 된다고 한 것 */
  acting: 'free' | 'asked' | null;
  /** 가려다 막혀 오류 화면이 떴는지 */
  isBroken: boolean;
  readonly popups: Set<BrowserWindow>;
  readonly allow: (url: string) => Promise<void>;
  readonly onState: (isOpen: boolean) => void;
  usedAt: number;
  /** 마지막으로 손댄 곳과 그때의 주소 */
  touch: (PageTouch & { url: string; since: number }) | null;
  /** 들여다보는 쪽이 찍고 있는 것. 겹쳐 찍지 않는다 */
  peeking: Promise<NativeImage | null> | null;
  /** 지금 있는 서버의 이름. 아직 아무 데도 가지 않았으면 null */
  at: string | null;
  status: number;
  refusal: unknown;
  idle: ReturnType<typeof setTimeout> | undefined;
  /** 폭을 바꾸고 내려가는 일이 서로 엉키지 않게 차례로 한다 */
  last: Promise<unknown>;
}

interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

const WORLD = 999;
const LOAD_MS = 20_000;
/** 그림과 글이 더 오기를 기다리는 시간 */
const SETTLE_MS = 4_000;
const STEP_MS = 150;
const SCRIPT_MS = 10_000;
const SHOT_MS = 5_000;
const SHOT_TRIES = 5;
/** 들여다보는 쪽은 오래 기다리지 않는다 */
const PEEK_MS = 2_000;
const PEEK_QUALITY = 70;
/** 손댄 곳을 이만큼 보인다 */
const TOUCH_MS = 2_500;
/** 우리가 요청을 막았을 때 크로미움이 주는 번호 */
const BLOCKED_BY_US = -20;
const PDF_MS = 60_000;
const DOWNLOADS = 6;
const MAX_FILE = 50_000_000;
const KEY_CODES: Readonly<Record<PressKey, number>> = { Enter: 13, Escape: 27, Tab: 9, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35, PageUp: 33, PageDown: 34 };
const FREE: Aimed = { risk: 'free', why: '', role: '', name: '', x: 0, y: 0, mark: '' };
const WIDTH = 1_280;
const heightFor = (width: number) => (width < 600 ? 800 : 900);
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function within<T>(work: Promise<T>, ms: number, signal: AbortSignal | null, message: string): Promise<T> {
  signal?.throwIfAborted();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  work.catch(() => undefined);
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new CrawlError('timeout', message, { temporary: true })), ms);
        onAbort = () => reject(signal!.reason as Error);
        signal?.addEventListener('abort', onAbort, { once: true });
      }),
    ]);
  } finally {
    clearTimeout(timer);
    if (onAbort) signal?.removeEventListener('abort', onAbort);
  }
}

/** 사람의 화면에 뜨는 창과 클립보드를 막고, 창이 앞에 있을 때처럼 돌게 한다. 다른 사이트의 iframe도 */
async function keepQuiet({ debugger: link }: WebContents): Promise<void> {
  link.attach('1.3');
  const prepare = async (target?: string) => {
    await link.sendCommand('Page.enable', {}, target);
    await link.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: `(${hush.toString()})()`, runImmediately: true }, target);
    await link.sendCommand('Page.setInterceptFileChooserDialog', { enabled: true }, target);
    await link.sendCommand('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, target);
  };
  link.on('message', (_event, method, params: { sessionId?: string; targetInfo?: { type?: string } }) => {
    if (method !== 'Target.attachedToTarget' || !params.sessionId) return;
    const { sessionId, targetInfo } = params;
    const ready = targetInfo?.type === 'iframe' ? prepare(sessionId) : Promise.resolve();
    void ready.catch(() => undefined).then(() => link.sendCommand('Runtime.runIfWaitingForDebugger', {}, sessionId)).catch(() => undefined);
  });
  await prepare();
  await link.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
}

/**
 * 보이지 않는 창으로 페이지를 열어 두고 살펴본다. 마우스, 키보드, 앞에 있는 창을 건드리지 않는다.
 * 막는 사이트를 돌아가지 않고, 이 컴퓨터와 사내망은 사람이 직접 준 서버만 연다.
 */
export function createElectronViewer({ electron, partition = 'web-viewer-guest', maxPages = 4, idleMs = 5 * 60_000, allowInside = () => false, signedIn: openMine, reveal = (window) => window.show(), onStep }: ElectronViewerOptions): PageViewer {
  const timed = async <T>(step: ViewerStep, work: () => Promise<T>): Promise<T> => {
    const from = performance.now();
    try {
      return await work();
    } finally {
      onStep?.(step, performance.now() - from);
    }
  };
  const { BrowserWindow, session, net } = electron;
  const guest = session.fromPartition(partition, { cache: false });
  const pages = new Map<string, OpenPage>();
  const byContents = new Map<number, OpenPage>();
  const assertOutside = createOutsideGate(allowInside);
  let cleaning: Promise<void> = Promise.resolve();
  let opening = 0;
  let seq = 0;

  const refusePermissions = (web: Session) => {
    web.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
    web.setPermissionCheckHandler(() => false);
    web.setDevicePermissionHandler(() => false);
  };
  refusePermissions(guest);
  guest.on('will-download', (event) => event.preventDefault());
  async function inspect(page: OpenPage | undefined, web: Session, { url, method, resourceType }: OnBeforeRequestListenerDetails): Promise<void> {
    const address = url.replace(/^ws(?=s?:)/i, 'http');
    if (!isWeb(address)) return;
    const { hostname } = new URL(address);
    const isMove = resourceType === 'mainFrame';
    try {
      const isGiven = page !== undefined && page.inside === hostname && (page.at === null || page.at === hostname);
      if (!isGiven) await assertOutside(web, address);
      if (!isMove || !page) return;
      if (page.personal && !page.held && isBlockedSite(address)) throw new CrawlError('action_denied', '은행, 결제, 비밀번호 관리 사이트로는 가지 않습니다');
      if (page.acting === 'free' && method !== 'GET') throw new CrawlError('action_denied', '적은 것을 사이트로 보내려 해서 막았습니다. 보내는 단추를 직접 누르면 사람에게 묻습니다');
      // 사람이 쓰는 동안에는 사람이 가는 대로 둔다
      if (!isGiven && !page.held) await page.allow(address);
      page.at = hostname;
    } catch (error) {
      if (isMove && page) page.refusal ??= error;
      throw error;
    }
  }
  // 이 저장소는 우리만 쓴다. 어느 창의 것인지 모르는 부탁(service worker)도 안쪽으로는 못 간다
  guest.webRequest.onBeforeRequest((details, answer) => {
    inspect(details.webContentsId === undefined ? undefined : byContents.get(details.webContentsId), guest, details).then(() => answer({}), () => answer({ cancel: true }));
  });

  const need = (pageId: string): OpenPage => {
    const page = pages.get(pageId);
    if (!page || page.window.isDestroyed()) throw new CrawlError('not_found', '열려 있지 않은 페이지입니다. 오래 쓰지 않으면 저절로 닫힙니다');
    if (page.held) throw new CrawlError('action_denied', '지금은 사람이 이 페이지를 쓰고 있습니다', { temporary: true });
    return page;
  };
  const run = async <T>({ window: { webContents } }: OpenPage, script: (given: never) => T, given: unknown, signal: AbortSignal | null): Promise<Awaited<T>> => {
    const code = `JSON.stringify((${script.toString()})(${JSON.stringify(given ?? null)}))`;
    return JSON.parse(String(await within(webContents.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]), SCRIPT_MS, signal, '페이지가 멈춰 읽지 못했습니다'))) as Awaited<T>;
  };
  const toView = ({ pageId, status, personal }: OpenPage, { url, title, width, viewHeight, height }: Measured): ViewedPage => ({ pageId, url, title, status, width, viewHeight, height, signedIn: personal });

  /** 글이 더 늘지 않고 보이는 그림이 다 올 때까지. 끝나지 않는 페이지는 온 만큼만 본다 */
  const settle = (page: OpenPage, signal: AbortSignal, scrollTo: number | null = null): Promise<Measured> => timed('settle', () => waitCalm(page, signal, scrollTo));
  async function waitCalm(page: OpenPage, signal: AbortSignal, scrollTo: number | null): Promise<Measured> {
    const until = Date.now() + SETTLE_MS;
    let now = await run(page, measure, scrollTo, signal);
    for (let same = 0; same < 2 && Date.now() < until; ) {
      await pause(STEP_MS);
      const next = await run(page, measure, null, signal);
      same = next.text === now.text && next.height === now.height && next.pending === 0 ? same + 1 : 0;
      now = next;
    }
    return now;
  }
  async function resize(page: OpenPage, width: number | undefined, signal: AbortSignal): Promise<Measured> {
    const [now] = page.window.getContentSize();
    if (width !== undefined && width !== now) page.window.setContentSize(width, heightFor(width));
    if (width !== undefined) page.width = width;
    return settle(page, signal);
  }
  /** 숨은 창은 처음 한두 번 찍지 못할 때가 있다 */
  const photograph = (page: OpenPage, signal: AbortSignal, area?: Area): Promise<NativeImage> => timed('photo', () => capture(page, signal, area));
  async function capture({ window }: OpenPage, signal: AbortSignal, area?: Area): Promise<NativeImage> {
    let failure: unknown;
    for (let turn = 0; turn < SHOT_TRIES; turn += 1) {
      try {
        const image = await within(window.webContents.capturePage(area, { stayHidden: true }), SHOT_MS, signal, '화면을 찍지 못했습니다');
        if (!image.isEmpty()) return image;
      } catch (error) {
        signal.throwIfAborted();
        failure = error;
      }
      await pause(STEP_MS);
    }
    throw new CrawlError('network', '화면을 찍지 못했습니다', { temporary: true, cause: failure });
  }
  /** 화면 배율이 달라도 페이지의 크기 그대로 */
  function toShot(image: NativeImage, top: number, width: number): PageShot {
    const from = performance.now();
    const sized = image.getSize().width === width ? image : image.resize({ width, quality: 'best' });
    const bytes = new Uint8Array(sized.toPNG());
    onStep?.('encode', performance.now() - from);
    return { top, ...sized.getSize(), bytes };
  }

  async function close(pageId: string): Promise<void> {
    const page = pages.get(pageId);
    if (!page) return;
    pages.delete(pageId);
    clearTimeout(page.idle);
    for (const popup of page.popups) popup.destroy();
    if (!page.window.isDestroyed()) page.window.destroy();
    page.onState(false);
    if (pages.size === 0 && opening === 0) await (cleaning = Promise.all([guest.clearStorageData(), guest.clearCache()]).then(() => undefined, () => undefined));
  }
  function keep(page: OpenPage): void {
    clearTimeout(page.idle);
    page.idle = setTimeout(() => void close(page.pageId), idleMs);
  }
  /** 한 페이지의 일은 차례로 한다. 하는 동안에는 저절로 닫지 않는다 */
  async function using<T>(pageId: string, signal: AbortSignal, work: (page: OpenPage) => Promise<T>): Promise<T> {
    const page = need(pageId);
    const asked = performance.now();
    const turn = page.last.then(async () => {
      onStep?.('wait', performance.now() - asked);
      signal.throwIfAborted();
      clearTimeout(need(pageId).idle);
      page.usedAt = Date.now();
      try {
        return await work(page);
      } finally {
        if (pages.has(pageId)) keep(page);
      }
    });
    page.last = turn.catch(() => undefined);
    return turn;
  }

  async function load(page: OpenPage, address: string, signal: AbortSignal): Promise<ViewedPage> {
    const { webContents } = page.window;
    const loading = webContents.loadURL(address);
    await timed('load', () => within(loading, LOAD_MS, signal, '페이지가 다 열리지 않았습니다')).catch((error: unknown) => {
      signal.throwIfAborted();
      if (page.refusal) throw page.refusal;
      // 광고 하나가 끝나지 않아도 화면은 그려져 있을 수 있다
      const isLate = error instanceof CrawlError && page.status !== 0;
      if (!isLate) throw error instanceof CrawlError ? error : new CrawlError('network', '페이지를 열지 못했습니다', { temporary: true, cause: error });
    });
    return check(page, await settle(page, signal), looksLikeSignIn(address));
  }
  /** 막혔거나 로그인하라는 화면이면 던진다. 사람이 다녀간 뒤에는 로그인하라고만 하지 않는다 */
  function check(page: OpenPage, now: Measured, wasSignIn: boolean): ViewedPage {
    if (page.refusal) throw page.refusal;
    if (!/html|xml|^text\/|^image\//.test(now.type)) throw new CrawlError('unsupported', `화면으로 볼 수 없는 종류입니다: ${now.type}`);
    if (CHALLENGE.test(now.html)) throw new CrawlError('blocked', '사이트가 로봇인지 확인하는 화면으로 막았습니다');
    if (page.status === 401 || (looksLikeSignIn(now.url) && !wasSignIn)) throw new CrawlError('needs_login', '로그인해야 볼 수 있는 페이지입니다');
    if (page.status === 403 || page.status === 451) throw new CrawlError('blocked', `사이트가 접근을 막았습니다 (${page.status})`);
    if (page.status === 429) throw new CrawlError('rate_limited', '사이트가 잠시 뒤에 오라고 했습니다 (429)', { temporary: true });
    return toView(page, now);
  }

  const send = ({ window: { webContents } }: OpenPage, method: string, params: object) => webContents.debugger.sendCommand(method, params);
  async function aimAt(page: OpenPage, kind: AimGiven['kind'], selector: string | null, signal: AbortSignal): Promise<Aimed> {
    const found = await run(page, aim, { kind, selector, signedIn: page.personal, inside: page.inside !== null }, signal);
    if (typeof found !== 'string') return found;
    if (found === 'invalid') throw new CrawlError('bad_address', `고르는 말이 올바르지 않습니다: ${selector}`);
    if (found === 'missing') throw new CrawlError('not_found', `페이지에 없는 자리입니다: ${selector}`);
    if (found === 'hidden') throw new CrawlError('not_found', `화면에 보이지 않아 누를 수 없습니다: ${selector}`);
    if (found === 'disabled') throw new CrawlError('action_denied', `지금은 누를 수 없게 되어 있습니다: ${selector}`);
    throw new CrawlError('not_found', `다른 것에 가려져 있습니다: ${found.slice('covered:'.length)}`, { temporary: true });
  }
  async function press(page: OpenPage, key: PressKey): Promise<void> {
    const code = KEY_CODES[key];
    const given = { key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code, ...(key === 'Enter' && { text: '\r' }) };
    await send(page, 'Input.dispatchKeyEvent', { type: key === 'Enter' ? 'keyDown' : 'rawKeyDown', ...given });
    await send(page, 'Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code });
  }
  async function perform(page: OpenPage, act: Exclude<PageAct, { kind: 'goto' | 'back' }>, aimed: Aimed, signal: AbortSignal): Promise<void> {
    if (act.kind === 'press') return press(page, act.key);
    if (act.kind === 'type') {
      const how = await run(page, ready, { selector: act.selector, text: act.text }, signal);
      if (how === 'missing' || how === 'readonly') throw new CrawlError('not_found', `글을 적을 수 있는 칸이 아닙니다: ${act.selector}`);
      if (how === 'done') return;
      if (act.text === '') return void (await send(page, 'Input.dispatchKeyEvent', { type: 'keyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 }), await send(page, 'Input.dispatchKeyEvent', { type: 'keyUp', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 }));
      return void (await send(page, 'Input.insertText', { text: act.text }));
    }
    if (act.kind === 'select') {
      const chosen = await run(page, choose, { selector: act.selector, option: act.text }, signal);
      if (chosen === null) throw new CrawlError('not_found', `고르는 목록이 아닙니다: ${act.selector}`);
      if (chosen !== true) throw new CrawlError('not_found', `목록에 없습니다. 있는 것: ${chosen.join(', ')}`);
      return;
    }
    const at = { x: aimed.x, y: aimed.y };
    await send(page, 'Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
    if (act.kind === 'hover') return;
    await send(page, 'Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, ...at });
    await send(page, 'Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...at });
  }
  /** 누른 뒤에 다른 곳으로 가기 시작했으면 다 열릴 때까지 */
  const arrive = (page: OpenPage, signal: AbortSignal): Promise<void> => timed('arrive', () => waitArrival(page, signal));
  async function waitArrival({ window: { webContents } }: OpenPage, signal: AbortSignal): Promise<void> {
    const until = Date.now() + LOAD_MS;
    for (let calm = 0; calm < 2 && Date.now() < until; calm = webContents.isLoadingMainFrame() ? 0 : calm + 1) {
      await pause(STEP_MS);
      signal.throwIfAborted();
    }
  }
  const touching = (page: OpenPage, { kind, name, at }: Pick<PageTouch, 'kind' | 'name' | 'at'>, waiting: boolean) => {
    page.touch = { kind, name, at, waiting, url: page.window.webContents.getURL(), since: Date.now() };
  };
  /** 다른 일의 차례에 끼어들지 않는다. 찍지 못하면 다음에 다시 본다 */
  async function glance(page: OpenPage): Promise<NativeImage | null> {
    const taken = await within(page.window.webContents.capturePage(undefined, { stayHidden: true }), PEEK_MS, null, '화면을 찍지 못했습니다').catch(() => null);
    return taken?.isEmpty() === false ? taken : null;
  }
  async function peek(pageId: string, imageWidth: number): Promise<PageGlimpse | null> {
    const page = pages.get(pageId);
    if (!page || page.window.isDestroyed()) return null;
    const taken = imageWidth > 0 && !page.held ? await (page.peeking ??= glance(page).finally(() => (page.peeking = null))) : null;
    // 찍는 사이에 닫혔거나 사람에게 넘어갔을 수 있다
    if (page.window.isDestroyed()) return null;
    const { webContents } = page.window;
    const [width = 0, viewHeight = 0] = page.window.getContentSize();
    const address = webContents.getURL();
    const url = address === 'about:blank' ? '' : address;
    const { touch } = page;
    const isFresh = touch !== null && (touch.waiting || Date.now() - touch.since < TOUCH_MS);
    const image = taken && !page.held ? new Uint8Array((taken.getSize().width > imageWidth ? taken.resize({ width: imageWidth, quality: 'good' }) : taken).toJPEG(PEEK_QUALITY)) : null;
    return {
      pageId, url, title: url && webContents.getTitle(), signedIn: page.personal, held: page.held, usedAt: page.usedAt, width, viewHeight, image,
      touch: isFresh ? { kind: touch.kind, name: touch.name, waiting: touch.waiting, at: touch.url === address ? touch.at : null } : null,
    };
  }

  /** 끝까지 내려갔다 와서, 내려와야 나오는 그림까지 부른다 */
  async function walkDown(page: OpenPage, signal: AbortSignal): Promise<Measured> {
    let now = await settle(page, signal, 0);
    for (let turn = 0; turn < 30 && now.top + now.viewHeight < now.height; turn += 1) now = await settle(page, signal, now.top + now.viewHeight);
    return settle(page, signal, 0);
  }
  const downloadFor = (page: OpenPage, signal: AbortSignal): Download => {
    let running = 0;
    const waiting: (() => void)[] = [];
    return async (given) => {
      if (running >= DOWNLOADS) await new Promise<void>((resolve) => waiting.push(resolve));
      running += 1;
      try {
        let url = given;
        for (let hop = 0; hop < 6; hop += 1) {
          if (!isWeb(url)) throw new CrawlError('unsupported', '웹 주소만 받을 수 있습니다');
          if (page.inside !== new URL(url).hostname || page.at !== page.inside) await assertOutside(page.web, url);
          const { status, headers, bytes } = await requestWith(net.request, page.web, url, { signal, signedIn: true, maxBytes: MAX_FILE });
          const next = status >= 300 && status < 400 && headers['location'] ? URL.parse(headers['location'], url)?.href : undefined;
          if (!next) {
            if (status !== 200) throw new CrawlError(status === 404 ? 'not_found' : status === 401 ? 'needs_login' : 'blocked', `사이트가 주지 않았습니다 (${status})`);
            return { url, type: headers['content-type'] ?? '', bytes };
          }
          url = next;
        }
        throw new CrawlError('network', '다른 곳으로 너무 많이 보냅니다');
      } finally {
        running -= 1;
        waiting.shift()?.();
      }
    };
  };

  return {
    async open(given, { signal, width = WIDTH, inside = false, allow = async () => undefined, signedIn = false, forHuman = false, onState }) {
      const address = cleanUrl(given);
      if (signedIn && isBlockedSite(address)) throw new CrawlError('action_denied', '은행, 결제, 비밀번호 관리 사이트는 내 계정으로 열지 않습니다');
      signal.throwIfAborted();
      if (pages.size + opening >= maxPages) throw new CrawlError('rate_limited', `한꺼번에 ${maxPages}개까지만 열어 둡니다. 다 본 페이지를 닫아 주세요`, { temporary: true });
      opening += 1;
      let page: OpenPage;
      try {
        await cleaning;
        const mine = signedIn ? await openMine?.() : undefined;
        if (signedIn && !mine) throw new CrawlError('unsupported', '로그인해 둔 저장소가 없습니다');
        const web = mine?.session ?? guest;
        if (mine) refusePermissions(web);
        const window = new BrowserWindow({
          show: false, focusable: false, skipTaskbar: true, autoHideMenuBar: true, enableLargerThanScreen: true, useContentSize: true, width, height: heightFor(width),
          webPreferences: { ...SAFE, session: web, backgroundThrottling: false, disableDialogs: true, spellcheck: false },
        });
        const { webContents } = window;
        const { id } = webContents;
        page = { pageId: `page-${(seq += 1)}`, window, inside: inside ? new URL(address).hostname : null, allow, web, personal: signedIn, held: false, width, acting: null, isBroken: false, popups: new Set(), onState: (isOpen) => onState?.(page.pageId, isOpen), usedAt: Date.now(), touch: null, peeking: null, at: null, status: 0, refusal: undefined, idle: undefined, last: Promise.resolve() };
        pages.set(page.pageId, page);
        byContents.set(id, page);
        const stopWatching = mine?.watch(id, (details) => inspect(page, web, details));
        const noDownload = (event: { preventDefault: () => void }, _item: unknown, from: WebContents) => from?.id === id && event.preventDefault();
        if (mine) web.on('will-download', noDownload);
        window.once('closed', () => {
          stopWatching?.();
          web.off('will-download', noDownload);
          byContents.delete(id);
          void close(page.pageId);
        });
        webContents.setAudioMuted(true);
        window.removeMenu();
        window.on('page-title-updated', (event) => event.preventDefault());
        // 사람이 창을 닫아도 에이전트가 이어받을 수 있게 숨기기만 한다
        window.on('close', (event) => {
          if (!page.held) return;
          event.preventDefault();
          window.hide();
        });
        webContents.setWindowOpenHandler(({ url }) => {
          if (!isWeb(url)) return { action: 'deny' };
          // 사람이 쓰는 동안에는 다른 계정으로 로그인하는 작은 창이 뜰 수 있다
          if (page.held) return { action: 'allow', overrideBrowserWindowOptions: { show: window.isVisible(), autoHideMenuBar: true, webPreferences: { ...SAFE, session: web } } };
          // 에이전트가 누른 것이면 새 창 대신 그 자리에서 연다
          if (page.acting) void webContents.loadURL(url).catch(() => undefined);
          return { action: 'deny' };
        });
        webContents.on('did-create-window', (popup) => {
          page.popups.add(popup);
          popup.once('closed', () => page.popups.delete(popup));
          popup.on('page-title-updated', (event) => event.preventDefault());
          popup.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
          popup.webContents.on('will-navigate', (event) => !isWeb(event.url) && event.preventDefault());
          popup.webContents.on('did-navigate', (_event, url) => popup.setTitle(titleFor(url)));
          const forget = mine?.watch(popup.webContents.id, (details) => inspect(undefined, web, details));
          if (forget) popup.once('closed', forget);
        });
        webContents.on('will-prevent-unload', (event) => event.preventDefault());
        webContents.on('will-navigate', (event) => !isWeb(event.url) && event.preventDefault());
        webContents.on('select-client-certificate', (event, _url, _list, choose) => (event.preventDefault(), (choose as () => void)()));
        webContents.on('did-navigate', (_event, url, code) => {
          page.status = code;
          window.setTitle(titleFor(url));
        });
        webContents.on('did-fail-load', (_event, code, _text, _url, isMainFrame) => void (isMainFrame && code === BLOCKED_BY_US && (page.isBroken = true)));
        webContents.on('render-process-gone', () => void close(page.pageId));
        page.onState(true);
      } finally {
        opening -= 1;
      }
      try {
        return await using(page.pageId, signal, async () => {
          await timed('window', async () => {
            await page.window.loadURL('about:blank');
            await keepQuiet(page.window.webContents);
          });
          page.status = 0;
          return load(page, address, signal).catch(async (error: unknown) => {
            if (!forHuman || page.refusal || !(error instanceof CrawlError) || !['needs_login', 'blocked'].includes(error.code)) throw error;
            return toView(page, await run(page, measure, null, signal));
          });
        });
      } catch (error) {
        await close(page.pageId);
        throw error;
      }
    },

    shoot: (pageId, { signal, width, from = 0, screens = 1, selector }) =>
      using(pageId, signal, async (page) => {
        let now = await resize(page, width, signal);
        if (selector !== undefined) {
          await run(page, locate, selector, signal);
          // 내려간 자리에서 새로 온 것까지 기다린 뒤에 다시 잰다
          now = await settle(page, signal);
          const area = await run(page, locate, selector, signal);
          if (area === 'invalid') throw new CrawlError('bad_address', `고르는 말이 올바르지 않습니다: ${selector}`);
          if (area === null) throw new CrawlError('not_found', `페이지에 없는 자리입니다: ${selector}`);
          if (area.width < 1 || area.height < 1) throw new CrawlError('not_found', `화면에 보이지 않는 자리입니다: ${selector}`);
          const { whole, ...box } = area;
          return { page: toView(page, now), shots: [toShot(await photograph(page, signal, box), now.top + area.y, area.width)], left: Math.max(0, whole - area.height) };
        }
        const shots: PageShot[] = [];
        let end = from ?? now.top;
        while (shots.length < screens && (shots.length === 0 || end < now.height)) {
          now = await settle(page, signal, end);
          shots.push(toShot(await photograph(page, signal), now.top, now.width));
          end = now.top + now.viewHeight;
        }
        return { page: toView(page, now), shots, left: Math.max(0, now.height - end) };
      }),

    look: (pageId, { signal, width }) =>
      using(pageId, signal, async (page) => {
        await resize(page, width, signal);
        const now = await settle(page, signal, 0);
        return { page: toView(page, now), ...(await timed('read', () => run(page, look, null, signal))) };
      }),

    html: (pageId, { signal, selector, maxChars = 20_000 }) =>
      using(pageId, signal, async (page) => {
        const read = await timed('read', () => run(page, readHtml, { selector, maxChars }, signal));
        if (read === 'invalid') throw new CrawlError('bad_address', `고르는 말이 올바르지 않습니다: ${selector}`);
        if (read === null) throw new CrawlError('not_found', `페이지에 없는 자리입니다: ${selector}`);
        return { page: toView(page, await run(page, measure, null, signal)), selector, ...read };
      }),

    act: (pageId, act, { signal, approve }) =>
      using(pageId, signal, async (page) => {
        const { webContents } = page.window;
        const before = webContents.getURL();
        const wasSignIn = looksLikeSignIn(before);
        if (page.personal && isBlockedSite(before)) throw new CrawlError('action_denied', '은행, 결제, 비밀번호 관리 사이트에서는 누르지 않습니다');
        page.refusal = undefined;
        page.isBroken = false;
        const done = async (target: ActTarget | null) => {
          // 막은 자리에는 빈 오류 화면이 남는다. 보던 곳으로 돌아가 이어서 할 수 있게 한다
          if (page.refusal && page.isBroken && webContents.navigationHistory.canGoBack()) {
            webContents.navigationHistory.goBack();
            await arrive(page, signal);
          }
          const now = check(page, await settle(page, signal), wasSignIn);
          return { page: now, target, moved: now.url !== before };
        };
        if (act.kind === 'goto') {
          const address = cleanUrl(act.url, before);
          const { host, pathname, search } = new URL(address);
          const target: ActTarget = { risk: CHANGES_SOMETHING.test(pathname + search) ? 'ask' : 'free', why: '열기만 해도 바뀔 수 있는 주소입니다', role: 'link', name: `${host}${pathname}` };
          if (target.risk === 'ask') {
            await approve(target, toView(page, await run(page, measure, null, signal)));
            signal.throwIfAborted();
          }
          await load(page, address, signal);
          return done(target);
        }
        try {
          if (act.kind === 'back') {
            if (!webContents.navigationHistory.canGoBack()) throw new CrawlError('not_found', '앞에 보던 페이지가 없습니다');
            page.acting = 'free';
            webContents.navigationHistory.goBack();
            await arrive(page, signal);
            return await done(null);
          }
          const kind = act.kind === 'press' ? 'enter' : act.kind;
          if (act.kind === 'press' && act.selector !== undefined) {
            const how = await run(page, focusOn, act.selector, signal);
            if (!how) throw new CrawlError('not_found', `페이지에 없는 자리입니다: ${act.selector}`);
          }
          const needsLook = act.kind !== 'press' || act.key === 'Enter';
          let aimed = needsLook ? await aimAt(page, kind, act.selector ?? null, signal) : FREE;
          const target: ActTarget = { risk: aimed.risk, why: aimed.why, role: aimed.role, name: aimed.name };
          if (aimed.risk === 'never') throw new CrawlError('action_denied', `${aimed.why}: ${aimed.name || aimed.role}`);
          const touched = act.kind === 'press' ? { kind: act.kind, name: act.key, at: needsLook ? { x: aimed.x, y: aimed.y } : null } : { kind: act.kind, name: aimed.name, at: { x: aimed.x, y: aimed.y } };
          touching(page, touched, aimed.risk !== 'free');
          if (aimed.risk !== 'free') {
            await approve(target, toView(page, await run(page, measure, null, signal)));
            signal.throwIfAborted();
            const again = await aimAt(page, kind, act.selector ?? null, signal);
            if (again.mark !== aimed.mark || webContents.getURL() !== before) throw new CrawlError('not_found', '묻는 사이에 페이지가 바뀌었습니다. 다시 보고 누르세요', { temporary: true });
            aimed = again;
            touching(page, touched, false);
          }
          page.acting = aimed.risk === 'ask' ? 'asked' : 'free';
          await perform(page, act, aimed, signal);
          await arrive(page, signal);
          return await done(needsLook ? target : null);
        } finally {
          page.acting = null;
          // 안 된다고 한 것은 하지 않았다
          if (page.touch?.waiting) page.touch = null;
        }
      }),

    async handOver(pageId) {
      const page = need(pageId);
      await page.last;
      const { window } = need(pageId);
      page.held = true;
      page.personal = true;
      clearTimeout(page.idle);
      await send(page, 'Page.setInterceptFileChooserDialog', { enabled: false });
      window.setTitle(titleFor(window.webContents.getURL()));
      window.setFocusable(true);
      window.setSkipTaskbar(false);
      const now = toView(page, await run(page, measure, null, null));
      reveal(window);
      return now;
    },
    async takeBack(pageId, { signal }) {
      const page = pages.get(pageId);
      if (!page || page.window.isDestroyed()) throw new CrawlError('not_found', '열려 있지 않은 페이지입니다');
      if (page.held) {
        for (const popup of page.popups) popup.destroy();
        page.window.hide();
        page.window.setFocusable(false);
        page.window.setSkipTaskbar(true);
        page.window.setContentSize(page.width, heightFor(page.width));
        await send(page, 'Page.setInterceptFileChooserDialog', { enabled: true });
        page.held = false;
        page.refusal = undefined;
      }
      return using(pageId, signal, async () => {
        await arrive(page, signal);
        return check(page, await settle(page, signal), true);
      });
    },

    pdf: (pageId, { signal }) =>
      using(pageId, signal, async (page) => {
        const now = await walkDown(page, signal);
        const bytes = await within(page.window.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true }), PDF_MS, signal, 'PDF로 만드는 데 너무 오래 걸립니다');
        return { page: toView(page, now), bytes: new Uint8Array(bytes) };
      }),

    files: (pageId, { signal, urls }) =>
      using(pageId, signal, async (page) => {
        const download = downloadFor(page, signal);
        if (urls === undefined) {
          const now = await walkDown(page, signal);
          const bundled = await bundlePage(await run(page, copyPage, null, signal), now.url, download);
          signal.throwIfAborted();
          return { page: toView(page, now), ...bundled };
        }
        const now = await run(page, measure, null, signal);
        const files: PageFile[] = [];
        const failed: SavedPageFiles['failed'] = [];
        for (const given of urls) {
          try {
            const address = cleanUrl(given, now.url);
            if (page.inside !== new URL(address).hostname) await page.allow(address);
            const got = await download(address);
            const path = fileNameOf(got.url, got.type);
            if (path === null) failed.push({ url: address, why: `받아 두지 않는 종류입니다: ${got.type || '모름'}` });
            else files.push({ path, ...got });
          } catch (error) {
            signal.throwIfAborted();
            failed.push({ url: URL.parse(given, now.url)?.href ?? given, why: error instanceof Error ? error.message : String(error) });
          }
        }
        return { page: toView(page, now), files, failed };
      }),

    peek: (pageId, { imageWidth }) => peek(pageId, imageWidth),
    close,
    async closeAll() {
      await Promise.all([...pages.keys()].map(close));
    },
  };
}
