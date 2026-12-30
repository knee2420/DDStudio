import { BrowserWindow, net, session } from 'electron';
import type { PageBrowser, Requester } from 'web-crawler/crawl';
import type { ElectronWeb } from 'web-crawler/electron';
import { WEB_PARTITION, type IWebEngine } from '../common/webCrawler';

/** 앱에 든 크로미움. 처음 쓸 때 켠다 */
export class WebEngineMainService implements IWebEngine {
  private opening: Promise<ElectronWeb> | undefined;

  /** insideOrigins : 막지 않을 안쪽 주소. 시험용 서버에만 쓴다 */
  constructor(private readonly insideOrigins: readonly string[]) {}

  readonly request: Requester = async (url, options) => (await this.open()).request(url, options);
  readonly browser: PageBrowser = { render: async (url, options) => (await this.open()).browser.render(url, options) };

  async signIn(url: string): Promise<void> {
    await (await this.open()).openSignIn(url, { parent: BrowserWindow.getFocusedWindow() ?? undefined });
  }
  async signOut(): Promise<void> {
    await (await this.open()).signOut();
  }

  private open(): Promise<ElectronWeb> {
    this.opening ??= import('web-crawler/electron').then(({ createElectronWeb }) =>
      createElectronWeb({ electron: { BrowserWindow, net, session }, partition: WEB_PARTITION, allowInside: ({ origin }) => this.insideOrigins.includes(origin) }),
    );
    return this.opening;
  }
}
