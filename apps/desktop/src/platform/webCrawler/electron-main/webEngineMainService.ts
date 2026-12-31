import { BrowserWindow, net, session } from 'electron';
import type { PageBrowser, PageViewer, Requester } from 'web-crawler/crawl';
import type { ElectronWeb, ViewerStep } from 'web-crawler/electron';
import { WEB_PARTITION, type IWebEngine } from '../common/webCrawler';

/** 에이전트가 보는 페이지만 쓰는 저장소. 디스크에 남지 않고, 사용자의 로그인과 섞이지 않는다 */
const VIEWER_PARTITION = 'web-viewer';

/** 앱에 든 크로미움. 처음 쓸 때 켠다 */
export class WebEngineMainService implements IWebEngine {
  private viewing: Promise<PageViewer> | undefined;
  private opening: Promise<ElectronWeb> | undefined;

  private readonly watched = new WeakSet<BrowserWindow>();

  /** insideOrigins : 막지 않을 안쪽 주소. 시험용 서버에만 쓴다 */
  constructor(
    private readonly insideOrigins: readonly string[],
    /** 시험에서는 사람에게 넘기는 창도 띄우지 않는다 */
    private readonly headless: boolean,
    /** 숨은 창의 단계마다 걸린 시간. 재지 않으면 비운다 */
    private readonly onStep?: (step: ViewerStep, ms: number) => void,
  ) {}

  readonly request: Requester = async (url, options) => (await this.open()).request(url, options);
  readonly browser: PageBrowser = { render: async (url, options) => (await this.open()).browser.render(url, options) };

  readonly viewer: PageViewer = {
    open: async (url, options) => {
      const viewer = await this.view();
      this.watch();
      return viewer.open(url, options);
    },
    shoot: async (pageId, options) => (await this.view()).shoot(pageId, options),
    look: async (pageId, options) => (await this.view()).look(pageId, options),
    html: async (pageId, options) => (await this.view()).html(pageId, options),
    act: async (pageId, act, options) => (await this.view()).act(pageId, act, options),
    handOver: async (pageId) => (await this.view()).handOver(pageId),
    takeBack: async (pageId, options) => (await this.view()).takeBack(pageId, options),
    pdf: async (pageId, options) => (await this.view()).pdf(pageId, options),
    files: async (pageId, options) => (await this.view()).files(pageId, options),
    peek: async (pageId, options) => (await this.viewing)?.peek(pageId, options) ?? null,
    close: async (pageId) => (await this.viewing)?.close(pageId),
    closeAll: async () => (await this.viewing)?.closeAll(),
  };

  async signIn(url: string): Promise<void> {
    await (await this.open()).openSignIn(url, { parent: BrowserWindow.getFocusedWindow() ?? undefined });
  }
  async signOut(): Promise<void> {
    await (await this.open()).signOut();
  }

  /** 앱의 창이 모두 닫히면 페이지를 보던 창도 닫는다. 숨은 창이 남아 있어 앱이 안 꺼지는 일이 없게 한다 */
  private watch(): void {
    const windows = BrowserWindow.getAllWindows().filter(({ webContents }) => webContents.session === session.defaultSession);
    if (windows.length === 0) return void this.viewer.closeAll();
    for (const window of windows) if (!this.watched.has(window)) this.watched.add(window.once('closed', () => this.watch()));
  }
  private readonly allowInside = ({ origin }: URL) => this.insideOrigins.includes(origin);
  private view(): Promise<PageViewer> {
    this.viewing ??= import('web-crawler/electron').then(({ createElectronViewer }) => 
      createElectronViewer({ electron: { BrowserWindow, net, session }, partition: VIEWER_PARTITION, maxPages: 6, allowInside: this.allowInside, onStep: this.onStep, signedIn: async () => (await this.open()).signedIn, ...(this.headless && { reveal: () => undefined }) }),
    );
    return this.viewing;
  }
  private open(): Promise<ElectronWeb> {
    this.opening ??= import('web-crawler/electron').then(({ createElectronWeb }) =>
      createElectronWeb({ electron: { BrowserWindow, net, session }, partition: WEB_PARTITION, allowInside: this.allowInside }),
    );
    return this.opening;
  }
}
