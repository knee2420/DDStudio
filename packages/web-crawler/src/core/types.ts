export type CrawlErrorCode =
  | 'bad_address'
  /** 내 컴퓨터나 회사 안쪽의 주소 */
  | 'inside_address'
  /** 사용자가 아직 이 사이트를 읽어도 된다고 하지 않았다 */
  | 'needs_consent'
  | 'needs_login'
  /** 동승 브라우저(Chrome 확장 또는 앱 내장 브라우저) 연결이 필요하다 */
  | 'needs_companion'
  /** 민감 사이트 차단 또는 사용자 거절로 동작이 막혔다 */
  | 'action_denied'
  /** 로그인해도 돈을 더 내야 보인다 */
  | 'paywall'
  | 'robots_denied'
  /** 사람인지 확인하는 화면이나 접근 막기. 돌아가는 길을 찾지 않는다 */
  | 'blocked'
  | 'not_found'
  | 'rate_limited'
  | 'server'
  | 'network'
  | 'timeout'
  | 'too_large'
  | 'unsupported'
  /** 스크립트로 그리는 페이지인데 그려 줄 브라우저가 없다 */
  | 'needs_browser'
  | 'no_text';

/** 본문 추출 방식. auto는 기사(Defuddle) 우선 후 목록/검색 구조화로 자동 전환 */
export type ExtractMode = 'auto' | 'article' | 'structured' | 'snapshot';
/** 수집 경로. auto는 백그라운드 우선 후 차단·로그인 시 동승 브라우저로 에스컬레이션 */
export type CrawlMode = 'auto' | 'background' | 'companion';

/** 중첩 iframe(네이버 블로그 mainFrame 등)에서 수집한 하위 프레임 HTML */
export interface FrameSnapshot {
  url: string;
  html: string;
}

/** 검색 결과·목록·게시판 항목 하나 */
export interface StructuredItem {
  title: string;
  url: string | null;
  snippet: string;
  meta?: string;
}
/** 페이지 안의 표 하나 */
export interface StructuredTable {
  caption: string | null;
  headers: string[];
  rows: string[][];
}
/** 포털·검색·목록 페이지에서 꺼낸 구조화 데이터 */
export interface StructuredPage {
  kind: 'search' | 'listing' | 'article' | 'app';
  headings: { level: number; text: string }[];
  items: StructuredItem[];
  tables: StructuredTable[];
  pagination: { label: string; url: string }[];
}

/** 접근성 트리 + ref 기반 상호작용 노드 하나 (`claude-in-chrome` / `@playwright/mcp` 방식) */
export interface SnapshotNode {
  ref: string;
  role: string;
  name: string;
  selector: string;
  value?: string;
  href?: string;
  sensitive?: boolean;
  disabled?: boolean;
  checked?: boolean;
  frameUrl?: string;
}
/** LLM에 바로 건넬 수 있는 토큰 절약형 접근성 스냅샷 */
export interface PageSnapshot {
  url: string;
  title: string;
  outline: string;
  nodes: SnapshotNode[];
  /** 비밀번호·카드·토큰 등 자동 마스킹된 민감 입력 칸 수 */
  redactedCount: number;
}

/** 한 번의 요청. 옮겨 가기(3xx)를 따라가지 않고 그대로 돌려준다 */
export interface RawResponse {
  status: number;
  /** 이름은 소문자 */
  headers: Record<string, string>;
  /** 압축을 푼 뒤의 것 */
  bytes: Uint8Array;
}
export interface RequestOptions {
  signal: AbortSignal;
  /** 사용자가 앱 안에서 로그인해 둔 것을 쓴다. 아니면 쿠키를 싣지 않는다 */
  signedIn: boolean;
  userAgent: string;
  maxBytes: number;
}
/** 앱에서는 Electron, 시험에서는 Node가 맡는다. 안쪽 주소를 막는 일도 여기서 한다 */
export type Requester = (url: string, options: RequestOptions) => Promise<RawResponse>;

/** 스크립트로 그리는 페이지를 열어 주는 앱 안의 브라우저 */
export interface PageBrowser {
  render: (
    url: string,
    options: {
      signal: AbortSignal;
      signedIn: boolean;
      /** 다른 페이지로 옮겨 가기 전에 부른다. 던지면 가지 않고, 던진 것이 그대로 나와야 한다 */
      allow: (url: string) => Promise<void>;
    },
  ) => Promise<{ url: string; status: number; html: string; frames?: FrameSnapshot[] }>;
}

/** 사용자가 허락한 것 */
export interface Grant {
  site: string;
  /** 이번 일에만 허락했으면 그 일의 번호. null이면 앞으로도 */
  run: string | null;
  /** 내 계정으로 읽어도 되는지. 그냥 읽는 것과 따로 허락받는다 */
  signedIn: boolean;
  grantedAt: number;
}
/** 허락을 적어 두는 곳. 앱이 디스크에 잇는다 */
export interface GrantStore {
  list: () => Promise<Grant[]>;
  add: (grant: Grant) => Promise<void>;
  /** 이 사이트에 준 허락을 모두 거둔다 */
  remove: (site: string) => Promise<void>;
}

/** 페이지가 스스로 적어 둔 부탁. 쓰는 쪽이 보고 정한다 */
export type Notice = 'no_ai' | 'no_archive';

export type PageContent =
  | { kind: 'text'; markdown: string; /** 본문만 남긴 HTML. 스크립트는 없다. 화면에 보일 때 쓴다 */ html: string }
  | { kind: 'file'; name: string; mime: string; bytes: Uint8Array };

export interface WebPage {
  /** 옮겨 간 뒤의 주소 */
  url: string;
  title: string;
  author: string | null;
  published: string | null;
  description?: string | null;
  site?: string | null;
  content: PageContent;
  /** 이 페이지가 가리키는 웹 주소. 순서대로, 겹치지 않게 */
  links: string[];
  notices: Notice[];
  /** 본문이 거의 없고 다른 곳으로 가는 길만 있다 */
  thin: boolean;
  /** 검색 결과·목록·표 등 구조화 정보 (포털/목록 페이지 대응) */
  structured?: StructuredPage;
  /** 접근성 트리 + ref 개요 (`mode: 'snapshot'` 또는 동승 브라우저 읽기 시) */
  snapshot?: PageSnapshot;
  /** 함께 수집한 하위 iframe 개수 */
  frameCount?: number;
}
export interface PageRead extends WebPage {
  via: 'request' | 'browser' | 'companion';
  /** 내 계정으로 읽었다. 남에게 넘기면 안 되는 내용일 수 있다 */
  signedIn: boolean;
  readAt: number;
}

export interface PageSource {
  url: string;
  mime: string;
  charset: string | null;
  bytes: Uint8Array;
  /** 중첩 iframe에서 함께 수집한 HTML 조각 */
  frames?: readonly FrameSnapshot[];
  /** 추출 모드 (기본 auto) */
  mode?: ExtractMode;
}
export interface Extracted {
  page: WebPage;
  asksPassword: boolean;
  /** 구독자만 볼 수 있다고 적혀 있다 */
  subscribersOnly: boolean;
  /** 사람인지 확인하는 화면이다 */
  challenge: boolean;
}

export interface ReadOptions {
  /** 이번 일의 번호. 이번에만 허락한 것을 찾을 때 쓴다 */
  run?: string | null;
  signedIn?: boolean;
  signal: AbortSignal;
  onStep?: (text: string) => void;
  /** 수집 경로 (기본 background; auto면 차단·로그인 시 동승 브라우저로 에스컬레이션) */
  mode?: CrawlMode;
  /** 본문 추출 방식 (기본 auto) */
  extractMode?: ExtractMode;
}

/** 동승 브라우저(Chrome 확장 또는 앱 내장 CDP 브라우저)의 연결 상태 */
export interface CompanionStatus {
  state: 'disconnected' | 'pairing' | 'connected';
  browser: string | null;
  profile: string | null;
  protocolVersion: number | null;
  tabGroup: string | null;
  tabsCount: number;
}
export interface CompanionTab {
  tabId: string;
  url: string;
  title: string;
  active: boolean;
  group: string | null;
}
export type CompanionAction =
  | { kind: 'click'; ref?: string; selector?: string }
  | { kind: 'type'; ref?: string; selector?: string; text: string; clear?: boolean; submit?: boolean }
  | { kind: 'press'; key: string }
  | { kind: 'scroll'; direction: 'up' | 'down' | 'top' | 'bottom'; amount?: number }
  | { kind: 'navigate'; url: string }
  | { kind: 'wait'; ms: number }
  | { kind: 'evaluate'; script: string };

export type CompanionActionResult =
  | { ok: true; url: string; title: string; value?: unknown }
  | { ok: false; code: CrawlErrorCode; message: string };

export interface NetworkEntry {
  url: string;
  method: string;
  status: number | null;
  resourceType: string;
  contentType: string | null;
  durationMs: number | null;
}

export interface CompanionPage {
  tabId: string;
  url: string;
  title: string;
  html: string;
  frames: FrameSnapshot[];
  extracted: Extracted;
  snapshot: PageSnapshot;
}

/**
 * 사용자의 실제 Chrome 확장 또는 앱 내장 CDP 브라우저에 동승해 읽고 조작하는 계약.
 * `claude-in-chrome` / `BrowserMCP` / `@playwright/mcp --extension` 패턴을 단일 인터페이스로 추상화한다.
 */
export interface BrowserCompanion {
  status: () => CompanionStatus;
  onStatus?: (listener: (status: CompanionStatus) => void) => () => void;
  listTabs: (signal?: AbortSignal) => Promise<CompanionTab[]>;
  openTab: (url: string, options?: { background?: boolean; tabGroup?: string; signal?: AbortSignal }) => Promise<CompanionTab>;
  closeTab: (tabId: string, signal?: AbortSignal) => Promise<void>;
  readTab: (tabId: string, options?: { mode?: ExtractMode; includeFrames?: boolean; signal?: AbortSignal }) => Promise<CompanionPage>;
  act: (tabId: string, action: CompanionAction, signal?: AbortSignal) => Promise<CompanionActionResult>;
  capture: (tabId: string, signal?: AbortSignal) => Promise<{ mime: 'image/png'; bytes: Uint8Array }>;
  readNetwork: (tabId: string, options?: { limit?: number; signal?: AbortSignal }) => Promise<NetworkEntry[]>;
}

export interface CompanionApproval {
  tabId: string;
  url: string;
  action: CompanionAction;
  reason: string;
}

/** 상용 환경에서 사용자 계정을 보호하기 위한 동승 브라우저 보안 정책 */
export interface CompanionPolicy {
  /** 접근을 원천 차단할 민감 사이트(은행·결제·비밀번호 관리자 등) */
  blockedSites?: readonly (string | RegExp)[];
  /** 허용된 도메인 목록. 지정하면 이 목록(또는 GrantStore) 밖은 거절한다 */
  allowedSites?: readonly string[];
  /** 사용자 계정 보호를 위한 동시 작업 탭 상한 (기본 2) */
  maxConcurrentTabs?: number;
  /** 사용자 계정 보호를 위한 사이트별 최소 간격 ms (기본 800) */
  minGapMs?: number;
  /** 클릭/입력/스크립트 실행 등 상태 변경 동작 전 사용자 승인 요구 여부 (기본 true) */
  requireApprovalForWrites?: boolean;
  /** 상태 변경 동작 승인 콜백 */
  approveAction?: (request: CompanionApproval) => Promise<boolean>;
  /** 에이전트 전용 탭 그룹 이름 (기본 'AI Research') */
  tabGroup?: string;
}

/** 외부 검색 API(네이버·Brave·Tavily·Exa 등) 어댑터 계약 */
export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  published?: string | null;
  source?: string | null;
}
export interface SearchProvider {
  id: string;
  title: string;
  search: (query: string, options: { max?: number; signal: AbortSignal }) => Promise<SearchResult[]>;
}

export interface FoundPage {
  url: string;
  /** 고친 날. 모르면 null */
  updated: string | null;
}

export interface WebCrawlerOptions {
  request: Requester;
  browser?: PageBrowser;
  /** 동승 브라우저(Chrome 확장 브릿지 또는 앱 내장 Electron CDP 동승) */
  companion?: BrowserCompanion;
  companionPolicy?: CompanionPolicy;
  /** 검색 API 어댑터 (포털 검색 결과를 봇 크롤링 대신 API로 보완할 때) */
  searchProviders?: readonly SearchProvider[];
  grants?: GrantStore;
  /** 본문을 꺼내는 일이 무거우면 앱이 일꾼 프로세스로 옮긴다 */
  extract?: (source: PageSource) => Promise<Extracted> | Extracted;
  /** robots.txt에서 우리를 가리키는 이름이자, 서버에 밝히는 이름 */
  agentName: string;
  /** 한 사이트에 다시 요청하기까지 둘 가장 짧은 간격. 기본값 1초 */
  gapMs?: number;
  /** 한 장의 크기. 기본값 30MB */
  maxBytes?: number;
}

export interface WebCrawler {
  /** 한 장을 읽는다. 허락과 robots.txt는 옮겨 갈 때마다 확인한다. 못 읽으면 CrawlError */
  read: (url: string, options: ReadOptions) => Promise<PageRead>;
  /** 사이트 지도와 새 글 목록에서 주소를 찾는다 */
  discover: (url: string, options: ReadOptions) => Promise<FoundPage[]>;
  /** 등록된 검색 API로 후보 URL을 찾는다 */
  search?: (query: string, options: { providerId?: string; max?: number; signal: AbortSignal }) => Promise<SearchResult[]>;
  /** 연결된 동승 브라우저 (있으면) */
  companion?: BrowserCompanion;
  /** 사이트가 robots.txt로 막아 둔 주소면 던진다. 크롤러 말고 다른 길로 페이지를 열기 전에 부른다 */
  assertRobots: (url: string, signal: AbortSignal) => Promise<void>;
  /** 이 사이트에 다시 요청하기까지 둘 간격. robots.txt가 더 길게 적었으면 그만큼 */
  gapMs: (site: string) => number;
  /** 허락. 화면이 사용자의 답을 받은 뒤에만 부른다. 에이전트에게 도구로 주지 않는다 */
  grants: GrantStore;
}

/** 어디까지 읽을지. page: 준 주소만, section: 그 폴더 아래, site: 사이트 전체 */
export type CrawlScope = 'page' | 'section' | 'site';
export interface CrawlRequest {
  urls: string[];
  scope: CrawlScope;
  maxPages: number;
  /** 준 주소에서 몇 번까지 타고 들어갈지 */
  maxDepth: number;
  /** 수집 경로 (기본 background) */
  mode?: CrawlMode;
  /** 본문 추출 방식 (기본 auto) */
  extractMode?: ExtractMode;
}

export type CrawlQuestion =
  | { kind: 'consent'; sites: string[]; scope: CrawlScope; maxPages: number; /** 읽다가 다른 사이트로 옮겨 갔다 */ moved: boolean }
  | { kind: 'login'; sites: string[]; /** 로그인할 곳 */ url: string; pages: number }
  | { kind: 'companion'; sites: string[]; /** 동승 브라우저로 이어 읽을 주소 */ url: string; reason: string; pages: number };
export interface CrawlAnswer {
  /** 허락한 사이트. 물어본 것 가운데서만 받는다 */
  allow: string[];
  /** 다음에도 묻지 않는다 */
  always: boolean;
}

export type PageOutcome =
  | { url: string; ok: true; title: string; /** 읽은 것을 둔 곳. 맡은 쪽이 정한다 */ ref: string; finalUrl: string; links: string[] }
  | { url: string; ok: false; code: string; message: string; /** 허락이 필요한 사이트 (needs_consent) */ site?: string };

export interface CrawlHost {
  run: string;
  signal: AbortSignal;
  /** 여러 장을 읽는다. 몇 개씩 함께 돌릴지, 실패를 다시 할지는 맡은 쪽이 정한다 */
  readMany: (urls: string[], options: { round: number; signedIn: boolean; companion?: boolean }) => Promise<PageOutcome[]>;
  /** 사용자에게 묻는다. 에이전트가 대신 답하게 하지 않는다 */
  ask: (question: CrawlQuestion) => Promise<unknown>;
  report?: (progress: { doing: string; done: number; total: number }) => void;
}

export interface CrawlReport {
  pages: PageOutcome[];
  /** 찾았지만 장수 한도 때문에 읽지 않은 수 */
  left: number;
}
