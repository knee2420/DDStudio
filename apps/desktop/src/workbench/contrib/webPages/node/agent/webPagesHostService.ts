import type { TaskId } from 'contracts';
import { CrawlError, siteOf, type PageShot, type PageViewer, type ViewedPage } from 'web-crawler/crawl';
import { onUnexpectedError } from '../../../../../base/common/event';
import { Disposable } from '../../../../../base/common/lifecycle';
import { ITaskHostService } from '../../../../../platform/agentTasks/common/agentTasks';
import type { ToolCall } from '../../../../../platform/agentTasks/common/agentTool';
import { addToTool } from '../../../../../platform/agentTasks/node/toolTally';
import { IImageHostService } from '../../../../../platform/images/common/images';
import { registerSingleton } from '../../../../../platform/instantiation/common/extensions';
import { createServiceIdentifier } from '../../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../../platform/ipc/common/channels';
import type { OutputOf } from '../../../../../platform/ipc/common/ipc';
import { ITelemetryService } from '../../../../../platform/telemetry/common/telemetry';
import { CRAWL_ERRORS, INSIDE_GRANT, IWebCrawlerHostService, IWebEngine, SIGNED_IN_GRANT } from '../../../../../platform/webCrawler/common/webCrawler';
import { mentionsHost, WebPagesChanged, type WatchWebPages, type WebShot } from '../../common/webPages';

/** 일 하나가 함께 열어 둘 수 있는 페이지 */
const PAGES_PER_TASK = 3;
const REFUSED = '돌아갈 길을 찾지 말고 막혔다고 알리세요. 사람이 앱의 웹 탭에서 열어 주면 web.readTab으로 읽을 수 있습니다';
const HUMAN = '꼭 필요하면 web.handOver로 사람에게 넘기세요. 사람이 하고 나면 이어서 볼 수 있습니다';
const hintFor = ({ code, message }: CrawlError): string | undefined => {
  if (code === 'needs_login' || code === 'action_denied' || (code === 'blocked' && /로봇인지/.test(message))) return HUMAN;
  return ['blocked', 'robots_denied', 'paywall'].includes(code) ? REFUSED : undefined;
};

export const IWebPagesHostService = createServiceIdentifier<IWebPagesHostService>('webPagesHostService');
export interface OpenOptions {
  width?: number;
  /** 사용자가 로그인해 둔 것으로. 사이트마다 허락을 받는다 */
  signedIn?: boolean;
  /** 곧 사람에게 넘길 것. 로그인 화면이어도 닫지 않는다 */
  forHuman?: boolean;
}
export interface IWebPagesHostService {
  /** 사람의 허락이 필요하면 묻고 연다 */
  open(url: string, options: OpenOptions, call: ToolCall): Promise<ViewedPage>;
  /** 이 일이 연 페이지만 다룬다 */
  use<T>(pageId: string, taskId: TaskId, work: (viewer: PageViewer) => Promise<T>): Promise<T>;
  close(pageId: string, taskId: TaskId): Promise<void>;
  save(shots: readonly PageShot[]): Promise<WebShot[]>;
  /** 사람이 옆에서 보는 지금 모습. 하는 일을 기다리게 하지 않는다 */
  watch(taskId: TaskId, pageId: string | null, imageWidth: number): Promise<OutputOf<typeof WatchWebPages>>;
}

const toAppError = (error: unknown): AppError => {
  if (!(error instanceof CrawlError)) return AppError.from(error);
  // 묻다가 사람이 안 된다고 했으면 그 말이 앞선다
  return new AppError(CRAWL_ERRORS[error.code], error.message, { cause: error, retryable: error.temporary, hint: hintFor(error) });
};

/** 에이전트가 숨은 창에 열어 둔 페이지. 일이 끝나면 모두 닫는다 */
class WebPagesHostService extends Disposable implements IWebPagesHostService {
  private readonly owned = new Map<TaskId, Set<string>>();
  /** 지금 있는 창. 아직 열리는 중인 것도 */
  private readonly alive = new Map<TaskId, Set<string>>();

  constructor(
    tasks: ITaskHostService,
    private readonly engine: IWebEngine,
    private readonly crawler: IWebCrawlerHostService,
    private readonly images: IImageHostService,
    private readonly channel: IWindowChannel,
    private readonly telemetry: ITelemetryService,
  ) {
    super();
    this.register(
      tasks.onDidEnd(({ taskId }) => {
        const pages = this.owned.get(taskId) ?? [];
        this.owned.delete(taskId);
        for (const pageId of pages) void this.engine.viewer.close(pageId).catch(onUnexpectedError);
      }),
    );
  }

  async open(url: string, options: OpenOptions, call: ToolCall): Promise<ViewedPage> {
    const { taskId, signal, state } = call;
    const pages = this.owned.get(taskId) ?? new Set<string>();
    if (pages.size >= PAGES_PER_TASK) throw new AppError('invalid', `한 일에서 ${PAGES_PER_TASK}개까지만 열어 둡니다`, { hint: '다 본 페이지를 web.closePage로 닫으세요' });
    const { web } = state.run.request.scope;
    if (options.signedIn && URL.canParse(url)) {
      const site = siteOf(url);
      await call.requireGrant(SIGNED_IN_GRANT + site, { text: site, why: '이 사이트를 내 계정으로 로그인된 채로 열어, AI가 화면을 보고 찍습니다', canAlways: false });
    }
    try {
      const page = await this.openOutside(url, options, web === 'on' && !options.signedIn, call).catch(async (error: unknown) => {
        // 이 컴퓨터나 사내망의 주소. 사람이 준 것이 아니면 웹이 켜져 있어도 묻는다
        if (!(error instanceof CrawlError) || error.code !== 'inside_address' || !URL.canParse(url)) throw error;
        await this.allowInside(new URL(url), call);
        return this.engine.viewer.open(url, { signal, ...options, inside: true, onState: this.track(taskId) });
      });
      if (signal.aborted) {
        await this.engine.viewer.close(page.pageId);
        signal.throwIfAborted();
      }
      this.owned.set(taskId, pages.add(page.pageId));
      return page;
    } catch (error) {
      throw toAppError(error);
    }
  }
  private async openOutside(url: string, options: OpenOptions, anywhere: boolean, { taskId, signal }: ToolCall): Promise<ViewedPage> {
    const crawler = await this.crawler.load();
    const allow = async (next: string) => {
      if (!anywhere && siteOf(next) !== siteOf(url)) throw new CrawlError('needs_consent', `허락받지 않은 다른 사이트로 옮겨 갑니다: ${siteOf(next)}. 그 주소로 다시 열면 사람에게 묻습니다`, { site: siteOf(next) });
      await crawler.assertRobots(next, signal);
    };
    return this.engine.viewer.open(url, { signal, ...options, allow, onState: this.track(taskId) });
  }
  private track(taskId: TaskId): (pageId: string, isOpen: boolean) => void {
    return (pageId, isOpen) => {
      const pages = this.alive.get(taskId) ?? new Set<string>();
      if (isOpen) pages.add(pageId);
      else pages.delete(pageId);
      if (pages.size > 0) this.alive.set(taskId, pages);
      else this.alive.delete(taskId);
      this.channel.notify(WebPagesChanged, { taskId, count: pages.size });
    };
  }
  async watch(taskId: TaskId, pageId: string | null, imageWidth: number): Promise<OutputOf<typeof WatchWebPages>> {
    const { viewer } = this.engine;
    const seen = (await Promise.all([...(this.alive.get(taskId) ?? [])].map((id) => viewer.peek(id, { imageWidth: 0 })))).filter((page) => page !== null);
    const pages = seen.map(({ pageId: id, url, title, signedIn, held }) => ({ pageId: id, url, title, signedIn, held }));
    const target = seen.find((page) => page.pageId === pageId) ?? seen.toSorted((a, b) => b.usedAt - a.usedAt)[0];
    if (!target || imageWidth === 0) return { pages, frame: null };
    const from = performance.now();
    const shown = await viewer.peek(target.pageId, { imageWidth });
    if (!shown) return { pages, frame: null };
    const { image, width, viewHeight, touch } = shown;
    if (image) this.telemetry.observe('features.webWatch.frame', performance.now() - from, { unit: 'ms', about: { kb: Math.round(image.byteLength / 1024) } });
    return { pages, frame: { pageId: target.pageId, image, width, height: viewHeight, touch } };
  }
  private async allowInside({ host }: URL, { state, requireGrant }: ToolCall): Promise<void> {
    if (await this.crawler.grants.hasCap('inside', host)) return;
    const { prompt, openPages } = state.run.request;
    const isGiven = mentionsHost(prompt, host) || openPages.some(({ address }) => URL.parse(address)?.host === host);
    if (!isGiven) await requireGrant(INSIDE_GRANT + host, { text: host, why: '이 컴퓨터나 사내망 안의 주소를 엽니다', canAlways: false });
  }

  async use<T>(pageId: string, taskId: TaskId, work: (viewer: PageViewer) => Promise<T>): Promise<T> {
    if (!this.owned.get(taskId)?.has(pageId)) throw new AppError('not_found', '이 일에서 연 페이지가 아닙니다', { hint: 'web.openPage로 여세요' });
    try {
      return await work(this.engine.viewer);
    } catch (error) {
      // 오래 쓰지 않아 닫힌 것은 자리를 비운다
      if (error instanceof CrawlError && error.code === 'not_found' && /열려 있지 않은/.test(error.message)) this.owned.get(taskId)?.delete(pageId);
      throw toAppError(error);
    }
  }
  async close(pageId: string, taskId: TaskId): Promise<void> {
    await this.use(pageId, taskId, (viewer) => viewer.close(pageId));
    this.owned.get(taskId)?.delete(pageId);
  }
  async save(shots: readonly PageShot[]): Promise<WebShot[]> {
    const saved: WebShot[] = [];
    const from = performance.now();
    for (const { top, bytes } of shots) saved.push({ top, ...(await this.images.save(bytes)) });
    addToTool({ page_save_ms: performance.now() - from, shots: shots.length, shot_kb: shots.reduce((sum, { bytes }) => sum + bytes.byteLength, 0) / 1024 });
    return saved;
  }
}
registerSingleton(IWebPagesHostService, WebPagesHostService, [ITaskHostService, IWebEngine, IWebCrawlerHostService, IImageHostService, IWindowChannel, ITelemetryService]);
