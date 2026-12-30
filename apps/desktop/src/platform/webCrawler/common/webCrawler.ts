import type { ErrorCode } from 'contracts';
import type { CrawlErrorCode, Grant, GrantStore, PageBrowser, Requester, WebCrawler } from 'web-crawler/crawl';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';

/** 사용자가 앱 안에서 로그인해 두는 저장소. 앱의 것과 섞이지 않고, 웹 보기와 크롤러가 함께 쓴다 */
export const WEB_PARTITION = 'persist:web';

export const IWebEngine = createServiceIdentifier<IWebEngine>('webEngine');
/** 앱에 든 브라우저로 웹에 닿는 길. 나머지는 Electron을 모르고 이것만 쓴다 */
export interface IWebEngine {
  readonly request: Requester;
  readonly browser: PageBrowser;
  /** 로그인 창을 띄운다. 사용자가 닫으면 끝난다. 비밀번호는 그 사이트로만 간다 */
  signIn(url: string): Promise<void>;
  /** 웹에 로그인해 둔 것을 모두 지운다 */
  signOut(): Promise<void>;
}

/** 허락을 디스크에 적어 두는 곳 */
export interface WebGrants extends GrantStore {
  /** 앞으로도 읽어도 된다고 한 것 */
  always(): Promise<Grant[]>;
}
export const IWebCrawlerHostService = createServiceIdentifier<IWebCrawlerHostService>('webCrawlerHostService');
export interface IWebCrawlerHostService {
  /** 사용자가 답한 뒤에만 더한다. 에이전트에게 도구로 주지 않는다 */
  readonly grants: WebGrants;
  /** 처음 쓸 때 불러온다. 본문을 뜯는 코드가 커서 앱을 켤 때 읽지 않는다 */
  load(): Promise<WebCrawler>;
  /** 이 사이트에 다시 요청하기까지 둘 간격. 아직 불러오지 않았으면 0 */
  gapMs(site: string): number;
}

/** 크롤러의 실패를 앱의 종류로 */
export const CRAWL_ERRORS: Readonly<Record<CrawlErrorCode, ErrorCode>> = {
  bad_address: 'invalid', unsupported: 'invalid', inside_address: 'denied', needs_consent: 'denied', action_denied: 'denied', robots_denied: 'denied', blocked: 'denied', paywall: 'denied',
  needs_login: 'needs_login', not_found: 'not_found', too_large: 'too_large', timeout: 'timeout', needs_companion: 'io_error', needs_browser: 'io_error', no_text: 'io_error', rate_limited: 'io_error', server: 'io_error', network: 'io_error',
};
