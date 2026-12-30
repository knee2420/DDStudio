import type {
  CompanionAction,
  CompanionActionResult,
  CompanionStatus,
  CompanionTab,
  CrawlMode,
  CrawlQuestion,
  CrawlScope,
  ExtractMode,
  Grant,
  NetworkEntry,
  PageSnapshot,
  StructuredPage,
} from '../src/index';

export interface PageRow {
  url: string;
  state: 'reading' | 'read' | 'failed';
  title: string | null;
  /** 지금 하는 일이나 못 읽은 까닭 */
  note: string;
  via?: 'request' | 'browser' | 'companion';
  drawn: boolean;
  signedIn: boolean;
  frameCount?: number;
  structuredCount?: number;
  redactedCount?: number;
}
export interface RunView {
  title: string;
  status: 'running' | 'asking' | 'done' | 'stopped' | 'broken';
  doing: string;
  done: number;
  total: number;
  left: number;
  mode: CrawlMode;
  extractMode: ExtractMode;
  question: CrawlQuestion | null;
  pages: PageRow[];
}
export interface ConsoleView {
  engine: string;
  run: RunView | null;
  grants: Grant[];
  companionStatus: CompanionStatus;
  companionSource: 'electron' | 'extension';
  bridgePort: number;
  pairingCode: string;
}
export interface PageView {
  url: string;
  title: string;
  html: string;
  markdown: string;
  via: 'request' | 'browser' | 'companion';
  frameCount: number;
  structured?: StructuredPage;
  snapshot?: PageSnapshot;
}

export interface CompanionApprovalView {
  id: string;
  tabId: string;
  url: string;
  action: CompanionAction;
  reason: string;
}

export interface CompanionReadView {
  tabId: string;
  url: string;
  title: string;
  markdown: string;
  html: string;
  frameCount: number;
  structured?: StructuredPage;
  snapshot?: PageSnapshot;
}

export interface CompanionConsoleView {
  engine: string;
  source: 'electron' | 'extension';
  status: CompanionStatus;
  bridgeStatus: CompanionStatus;
  bridgePort: number;
  pairingCode: string;
  extensionPath: string;
  tabs: CompanionTab[];
  policy: {
    blockedSites: string[];
    maxConcurrentTabs: number;
    minGapMs: number;
    autoApprove: boolean;
  };
  pendingApproval: CompanionApprovalView | null;
  lastAction: CompanionActionResult | null;
  lastPage: CompanionReadView | null;
  lastCaptureDataUrl: string | null;
  network: NetworkEntry[];
  quickUrls: { label: string; url: string }[];
}

export interface PresetSpec {
  id: string;
  title: string;
  look: string;
  scope: CrawlScope;
  mode?: CrawlMode;
  extractMode?: ExtractMode;
}

export const PRESETS: PresetSpec[] = [
  { id: 'news', title: '신문 기사 모으기', scope: 'site', look: '주소 하나만 줍니다. 사이트 지도에서 기사 12개를 찾아 한 쪽씩 천천히 읽습니다. 잠깐 실패한 쪽은 다시 하고, 없는 쪽과 읽지 말라는 쪽은 까닭을 남깁니다.' },
  { id: 'guide', title: '설명서 한 폴더', scope: 'section', look: '지도가 없어 링크를 따라갑니다. 그 폴더 아래만 두 번까지 타고 들어갑니다.' },
  { id: 'members', title: '로그인이 필요한 보고서', scope: 'page', look: '읽을 수 있는 것을 먼저 다 읽고 한 번만 묻습니다. [로그인 창 열기]를 누르면 진짜 창이 뜹니다. 아무 글자로나 로그인하고 창을 닫으세요.' },
  { id: 'mixed', title: '여러 사이트 섞기', scope: 'page', look: '화면에서만 그려지는 쪽은 앱에 든 브라우저로 그립니다. 막힌 쪽, 읽지 말라는 쪽, 옮겨 간 쪽도 섞여 있습니다.' },
  { id: 'portal', title: '포털 검색·비교표', scope: 'page', extractMode: 'structured', look: '검색 결과 카드 목록과 요금 비교 표, 다음 페이지 링크를 구조화 데이터와 Markdown으로 함께 추출합니다.' },
  { id: 'blog', title: '중첩 iframe 블로그', scope: 'page', extractMode: 'auto', look: '네이버 블로그처럼 바깥 껍데기 HTML은 비어 있고 mainFrame iframe 안에 본문이 들어있는 페이지를 Defuddle + 하위 프레임 수집으로 읽습니다.' },
  { id: 'escalate', title: '차단 → 동승 전환', scope: 'page', mode: 'auto', look: '백그라운드 요청이 봇 차단(403)에 걸리면 자동으로 동승 브라우저 전환을 묻고, 허락 시 동승 탭으로 이어서 읽습니다.' },
];

export const METHODS = [
  'view',
  'start',
  'answer',
  'signIn',
  'stop',
  'page',
  'revoke',
  'reset',
  'scenarios',
  'runScenario',
  'companionView',
  'companionSwitch',
  'companionRotateCode',
  'companionDisconnect',
  'companionOpen',
  'companionClose',
  'companionRead',
  'companionAct',
  'companionApprove',
  'companionCapture',
  'companionNetwork',
  'companionAutoApprove',
] as const;
export type Method = (typeof METHODS)[number];
