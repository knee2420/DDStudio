import { CrawlError } from '../../core/errors';
import type {
  CompanionAction,
  CompanionActionResult,
  CompanionStatus,
  CompanionTab,
  CrawlErrorCode,
  FrameSnapshot,
  NetworkEntry,
} from '../../core/types';

/** 프로세스 사이를 건너는 모양. 바이트는 base64로 적는다 */
export type Crossed<T> = { ok: true; value: T } | { ok: false; code: CrawlErrorCode | null; message: string; temporary: boolean; retryAfterMs?: number };

export interface RawCompanionTabRead {
  tabId: string;
  url: string;
  title: string;
  html: string;
  frames: FrameSnapshot[];
}

export interface HostFunctions {
  trust: (origins: string[]) => void;
  request: (id: string, url: string, options: { signedIn: boolean; userAgent: string; maxBytes: number }) => Promise<Crossed<{ status: number; headers: Record<string, string>; body: string }>>;
  render: (id: string, url: string, signedIn: boolean) => Promise<Crossed<{ url: string; status: number; html: string; frames?: FrameSnapshot[] }>>;
  cancel: (id: string) => void;
  /** autofill을 주면 창을 띄우지 않고 시험용 아이디로 대신 로그인한다. 우리가 띄운 시험용 사이트에서만 된다 */
  openSignIn: (url: string, autofill: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  versions: () => { electron: string; chrome: string; path: string };
  // 내장 Electron CDP 동승 브라우저
  companionStatus: () => CompanionStatus;
  companionListTabs: () => Promise<Crossed<CompanionTab[]>>;
  companionOpenTab: (url: string, options?: { background?: boolean; tabGroup?: string }) => Promise<Crossed<CompanionTab>>;
  companionCloseTab: (tabId: string) => Promise<Crossed<void>>;
  companionReadTab: (tabId: string, includeFrames: boolean) => Promise<Crossed<RawCompanionTabRead>>;
  companionAct: (tabId: string, action: CompanionAction) => Promise<Crossed<CompanionActionResult>>;
  companionCapture: (tabId: string) => Promise<Crossed<{ mime: 'image/png'; base64: string }>>;
  companionReadNetwork: (tabId: string, limit?: number) => Promise<Crossed<NetworkEntry[]>>;
  companionCloseAll: () => Promise<void>;
}
export interface CallerFunctions {
  allow: (id: string, url: string) => Promise<boolean>;
}

export async function pack<T>(work: () => Promise<T>): Promise<Crossed<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    const known = error instanceof CrawlError ? error : null;
    return { ok: false, code: known?.code ?? null, message: error instanceof Error ? error.message : String(error), temporary: known?.temporary ?? false, retryAfterMs: known?.retryAfterMs };
  }
}
export function unpack<T>(crossed: Crossed<T>): T {
  if (crossed.ok) return crossed.value;
  const { code, message, ...options } = crossed;
  throw code ? new CrawlError(code, message, options) : new Error(message);
}
