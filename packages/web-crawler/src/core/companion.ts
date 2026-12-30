import { cleanUrl, siteOf } from './address';
import { CrawlError } from './errors';
import type {
  BrowserCompanion,
  CompanionAction,
  CompanionActionResult,
  CompanionPage,
  CompanionPolicy,
  CompanionStatus,
  CompanionTab,
  ExtractMode,
  NetworkEntry,
  PageBrowser,
  PageSnapshot,
} from './types';

/** 기본 민감 사이트 차단 목록 (은행·결제·비밀번호 관리자 등) */
export const DEFAULT_BLOCKED_SITES: readonly RegExp[] = [
  /(?:^|\.)(?:kbstar|shinhan|wooribank|kebhana|hanabank|ibk|nonghyup|kakaobank|tossbank|kbanknow|epostbank|kfcc|citibank)\.(?:com|co\.kr|go\.kr|kr)$/i,
  /(?:^|\.)(?:paypal|stripe|checkout)\./i,
  /(?:^|\.)(?:1password|bitwarden|lastpass|dashlane|keepersecurity)\./i,
  /(?:^|\.)pay\.(?:naver|kakao)\.com$/i,
  /\b(?:internet-?banking|ebanking|paygate|cardpay)\b/i,
];

const SENSITIVE_QUERY_KEYS = /^(?:token|access_token|refresh_token|id_token|api_?key|secret|password|passwd|pwd|auth|code|session|sid|cookie|jwt|sig|signature)$/i;
const MUTATING_ACTIONS = new Set<CompanionAction['kind']>(['click', 'type', 'press', 'evaluate']);

export function isBlockedSite(address: string, policy: CompanionPolicy = {}): boolean {
  let host: string;
  try {
    host = new URL(address).hostname.toLowerCase();
  } catch {
    return false;
  }
  const rules = [...DEFAULT_BLOCKED_SITES, ...(policy.blockedSites ?? [])];
  return rules.some((rule) => (typeof rule === 'string' ? host === rule.toLowerCase() || host.endsWith(`.${rule.toLowerCase()}`) : rule.test(host) || rule.test(address)));
}

export function sanitizeNetworkUrl(raw: string): string {
  const parsed = URL.parse(raw);
  if (!parsed) return raw;
  for (const key of [...parsed.searchParams.keys()]) {
    if (SENSITIVE_QUERY_KEYS.test(key)) parsed.searchParams.set(key, '[REDACTED]');
  }
  return parsed.href;
}

const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal!.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });

/**
 * 상용 환경에서 사용자 브라우저 계정을 보호하는 동승 가드.
 * - 은행/결제/비밀번호 관리자 등 민감 사이트 원천 차단
 * - 도메인 허용 목록(allowedSites) 검사
 * - 동시 탭 수 제한(기본 2) 및 사이트별 최소 간격(기본 800ms)
 * - 클릭/입력/스크립트 실행 등 상태 변경 동작 승인 게이트
 * - 마지막 스냅샷의 `[eN]` ref → selector 자동 해석 및 민감 입력칸 보호
 * - 네트워크 URL의 토큰/비밀 키 마스킹
 */
export function createCompanionGuard(inner: BrowserCompanion, policy: CompanionPolicy = {}): BrowserCompanion {
  const maxConcurrentTabs = policy.maxConcurrentTabs ?? 2;
  const minGapMs = policy.minGapMs ?? 800;
  const requireApprovalForWrites = policy.requireApprovalForWrites ?? true;
  const tabGroup = policy.tabGroup ?? 'AI Research';

  const managedTabs = new Map<string, string>();
  const lastSnapshots = new Map<string, PageSnapshot>();
  const lastSiteVisit = new Map<string, number>();

  const assertConnected = () => {
    if (inner.status().state !== 'connected') {
      throw new CrawlError('needs_companion', '동승 브라우저(Chrome 확장 또는 내장 브라우저)가 연결되어 있지 않습니다');
    }
  };

  const assertUrlAllowed = (rawUrl: string) => {
    const clean = cleanUrl(rawUrl);
    if (isBlockedSite(clean, policy)) {
      throw new CrawlError('action_denied', `보안 정책상 민감 사이트에는 접근할 수 없습니다: ${siteOf(clean)}`);
    }
    if (policy.allowedSites && policy.allowedSites.length > 0) {
      const site = siteOf(clean);
      const ok = policy.allowedSites.some((allowed) => {
        const normalized = allowed.toLowerCase().replace(/^www\./, '');
        return site === normalized || site.endsWith(`.${normalized}`);
      });
      if (!ok) {
        throw new CrawlError('needs_consent', `동승 브라우저 허용 목록에 없는 사이트입니다: ${site}`, { site });
      }
    }
    return clean;
  };

  const pace = async (url: string, signal?: AbortSignal) => {
    if (minGapMs <= 0) return;
    const site = siteOf(url);
    const prev = lastSiteVisit.get(site);
    if (prev !== undefined) {
      const wait = minGapMs - (Date.now() - prev);
      if (wait > 0) await pause(wait, signal);
    }
    lastSiteVisit.set(site, Date.now());
  };

  const resolveTabUrl = async (tabId: string, signal?: AbortSignal): Promise<string | null> => {
    const known = managedTabs.get(tabId) ?? lastSnapshots.get(tabId)?.url;
    if (known) return known;
    const tabs = await inner.listTabs(signal);
    return tabs.find((tab) => tab.tabId === tabId)?.url ?? null;
  };

  return {
    status: (): CompanionStatus => inner.status(),
    ...(inner.onStatus && { onStatus: (listener) => inner.onStatus!(listener) }),

    async listTabs(signal?: AbortSignal): Promise<CompanionTab[]> {
      assertConnected();
      const tabs = await inner.listTabs(signal);
      // 민감 사이트 탭은 목록에서도 가려 에이전트가 존재조차 엿보지 못하게 한다
      return tabs.filter((tab) => !isBlockedSite(tab.url, policy));
    },

    async openTab(url: string, options = {}): Promise<CompanionTab> {
      assertConnected();
      const clean = assertUrlAllowed(url);
      if (managedTabs.size >= maxConcurrentTabs) {
        throw new CrawlError('rate_limited', `사용자 계정 보호를 위해 동승 탭은 동시에 ${maxConcurrentTabs}개까지만 엽니다`, { temporary: true, retryAfterMs: 1_000 });
      }
      await pace(clean, options.signal);
      const tab = await inner.openTab(clean, { background: options.background ?? true, tabGroup: options.tabGroup ?? tabGroup, signal: options.signal });
      managedTabs.set(tab.tabId, tab.url);
      return tab;
    },

    async closeTab(tabId: string, signal?: AbortSignal): Promise<void> {
      managedTabs.delete(tabId);
      lastSnapshots.delete(tabId);
      if (inner.status().state !== 'connected') return;
      await inner.closeTab(tabId, signal);
    },

    async readTab(tabId: string, options = {}): Promise<CompanionPage> {
      assertConnected();
      const currentUrl = await resolveTabUrl(tabId, options.signal);
      if (currentUrl) assertUrlAllowed(currentUrl);
      const page = await inner.readTab(tabId, { mode: options.mode ?? 'auto', includeFrames: options.includeFrames ?? true, signal: options.signal });
      assertUrlAllowed(page.url);
      managedTabs.set(tabId, page.url);
      lastSnapshots.set(tabId, page.snapshot);
      return page;
    },

    async act(tabId: string, action: CompanionAction, signal?: AbortSignal): Promise<CompanionActionResult> {
      assertConnected();
      const currentUrl = (await resolveTabUrl(tabId, signal)) ?? 'about:blank';
      if (currentUrl !== 'about:blank') assertUrlAllowed(currentUrl);

      let resolvedAction = action;
      let sensitiveTarget = false;
      if ((action.kind === 'click' || action.kind === 'type') && action.ref && !action.selector) {
        const node = lastSnapshots.get(tabId)?.nodes.find((each) => each.ref === action.ref);
        if (!node) return { ok: false, code: 'bad_address', message: `알 수 없는 요소 번호입니다: ${action.ref}` };
        resolvedAction = { ...action, selector: node.selector };
        sensitiveTarget = Boolean(node.sensitive);
      }

      if (sensitiveTarget && action.kind === 'type') {
        return {
          ok: false,
          code: 'action_denied',
          message: '민감 입력칸(비밀번호/결제/인증)에는 에이전트가 직접 입력할 수 없습니다. 사용자가 브라우저에서 직접 입력해 주세요',
        };
      }

      if (action.kind === 'navigate') {
        const nextUrl = assertUrlAllowed(action.url);
        await pace(nextUrl, signal);
        resolvedAction = { ...action, url: nextUrl };
      }

      if (MUTATING_ACTIONS.has(action.kind) && (requireApprovalForWrites || sensitiveTarget)) {
        const reason = sensitiveTarget
          ? '민감 입력칸(비밀번호/결제/인증)에 입력하려는 동작입니다'
          : action.kind === 'evaluate'
            ? '페이지 안에서 스크립트를 실행합니다'
            : `페이지에서 ${action.kind} 동작을 실행합니다`;
        const approved = policy.approveAction ? await policy.approveAction({ tabId, url: currentUrl, action: resolvedAction, reason }) : false;
        if (!approved) {
          return { ok: false, code: 'action_denied', message: `동작이 승인되지 않았습니다: ${reason}` };
        }
      }

      const result = await inner.act(tabId, resolvedAction, signal);
      if (result.ok && result.url) managedTabs.set(tabId, result.url);
      return result;
    },

    async capture(tabId: string, signal?: AbortSignal): Promise<{ mime: 'image/png'; bytes: Uint8Array }> {
      assertConnected();
      const currentUrl = await resolveTabUrl(tabId, signal);
      if (currentUrl) assertUrlAllowed(currentUrl);
      return inner.capture(tabId, signal);
    },

    async readNetwork(tabId: string, options = {}): Promise<NetworkEntry[]> {
      assertConnected();
      const currentUrl = await resolveTabUrl(tabId, options.signal);
      if (currentUrl) assertUrlAllowed(currentUrl);
      const entries = await inner.readNetwork(tabId, options);
      return entries.map((entry) => ({ ...entry, url: sanitizeNetworkUrl(entry.url) }));
    },
  };
}

/** `BrowserCompanion`을 기존 `PageBrowser` 인터페이스로 어댑팅한다 */
export function createCompanionPageBrowser(companion: BrowserCompanion, options: { tabGroup?: string } = {}): PageBrowser {
  return {
    async render(url, { signal, allow }) {
      await allow(url);
      const tab = await companion.openTab(url, { background: true, tabGroup: options.tabGroup, signal });
      try {
        const page = await companion.readTab(tab.tabId, { mode: 'auto', includeFrames: true, signal });
        await allow(page.url);
        return { url: page.url, status: 200, html: page.html, frames: page.frames };
      } finally {
        await companion.closeTab(tab.tabId).catch(() => undefined);
      }
    },
  };
}

export interface BrowserToolDescriptor {
  name: string;
  description: string;
  effect: 'read' | 'write';
  run: (input: Record<string, unknown>, signal?: AbortSignal) => Promise<unknown>;
}

/**
 * 에이전트 런타임에 바로 꽂을 수 있는 `claude-in-chrome` 스타일 브라우저 도구 묶음.
 * 프레임워크 비의존이라 MCP 서버나 agent-runtime 어디서든 감싸 쓸 수 있다.
 */
export function createBrowserTools(companion: BrowserCompanion): BrowserToolDescriptor[] {
  return [
    {
      name: 'browser_list_tabs',
      description: '동승 브라우저에 열려 있는 탭 목록을 조회한다(민감 사이트는 자동 제외).',
      effect: 'read',
      run: (_, signal) => companion.listTabs(signal),
    },
    {
      name: 'browser_open_tab',
      description: '동승 브라우저의 전용 탭 그룹에 새 탭을 연다.',
      effect: 'read',
      run: ({ url, background = true }, signal) => companion.openTab(String(url ?? ''), { background: Boolean(background), signal }),
    },
    {
      name: 'browser_close_tab',
      description: '에이전트가 열어 둔 탭을 닫는다.',
      effect: 'read',
      run: async ({ tabId }, signal) => {
        await companion.closeTab(String(tabId ?? ''), signal);
        return { closed: true };
      },
    },
    {
      name: 'browser_read_page',
      description: '탭의 접근성 트리([eN] ref 포함)와 구조화·본문 텍스트를 읽는다. 민감 입력칸은 자동 마스킹된다.',
      effect: 'read',
      run: async ({ tabId, mode = 'auto' }, signal) => {
        const page = await companion.readTab(String(tabId ?? ''), { mode: mode as ExtractMode, includeFrames: true, signal });
        return {
          tabId: page.tabId,
          url: page.url,
          title: page.title,
          frameCount: page.frames.length,
          snapshot: page.snapshot.outline,
          redactedCount: page.snapshot.redactedCount,
          structured: page.extracted.page.structured ?? null,
          markdown: page.extracted.page.content.kind === 'text' ? page.extracted.page.content.markdown.slice(0, 8_000) : `(파일: ${page.extracted.page.content.name})`,
        };
      },
    },
    {
      name: 'browser_act',
      description: '탭에서 클릭·입력·스크롤·이동·대기 동작을 수행한다. 상태 변경 동작은 사용자 승인 정책을 거친다.',
      effect: 'write',
      run: ({ tabId, action }, signal) => companion.act(String(tabId ?? ''), action as CompanionAction, signal),
    },
    {
      name: 'browser_capture',
      description: '현재 탭 화면을 PNG 스크린샷(base64)으로 캡처한다.',
      effect: 'read',
      run: async ({ tabId }, signal) => {
        const shot = await companion.capture(String(tabId ?? ''), signal);
        let binary = '';
        for (const byte of shot.bytes) binary += String.fromCharCode(byte);
        return { mime: shot.mime, bytes: shot.bytes.byteLength, base64: btoa(binary) };
      },
    },
    {
      name: 'browser_read_network',
      description: '탭에서 오간 XHR/Fetch 등 네트워크 요청 기록을 조회한다(토큰 파라미터는 자동 마스킹).',
      effect: 'read',
      run: ({ tabId, limit = 50 }, signal) => companion.readNetwork(String(tabId ?? ''), { limit: Number(limit), signal }),
    },
  ];
}
