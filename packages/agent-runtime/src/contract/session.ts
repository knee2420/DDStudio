/** 멀티 세션(메인 + 기준점 세션) · 권한 모드 · 엔진/예열 풀 상태 계약 (Markdown · Outline · Files 전용). */

export type PermissionMode = 'auto-stage' | 'ask' | 'plan';

export type AnchorSurfaceKind = 'markdown' | 'outline' | 'files';

export interface SessionAnchor {
  readonly surface: AnchorSurfaceKind;
  readonly path: string;
  readonly itemIds: readonly string[];
  readonly label: string;
}

export type SessionKind = 'main' | 'anchored';

export type SessionLifecycle = 'active' | 'anchor-lost' | 'completed';

export type SessionStatus =
  | 'idle'
  | 'running'
  | 'queued'
  | 'awaiting_approval'
  | 'needs_review'
  | 'error'
  | 'interrupted';

export interface RevealHint {
  readonly tool: string;
  readonly args: Readonly<Record<string, unknown>>;
}

export interface SessionEngineSelection {
  readonly provider: string;
  readonly model: string;
}

export interface WarmPoolSlot {
  readonly ready: number;
  readonly warming: number;
}

export interface EngineStatusSnapshot {
  readonly externalLlmEnabled: boolean;
  readonly primary: SessionEngineSelection;
  readonly modelsByProvider: Readonly<Record<string, readonly { readonly id: string; readonly name: string }[]>>;
  readonly warmPool?: Readonly<Record<string, WarmPoolSlot>>;
}

export interface SessionView {
  readonly key: string;
  readonly kind: SessionKind;
  readonly title: string;
  readonly instruction?: string;
  readonly anchor: SessionAnchor | null;
  readonly status: SessionStatus;
  readonly lifecycle: SessionLifecycle;
  readonly permissionMode: PermissionMode;
  readonly engine: SessionEngineSelection | null;
  readonly unread: boolean;
  readonly reviewCount: number;
  readonly queuedCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly completedAt?: string;
}

export interface SessionTabsState {
  readonly foreground: string;
  readonly tabs: readonly string[];
  readonly canGoBack: boolean;
}

export interface SessionStatusChangeEvent {
  readonly key: string;
  readonly prevStatus: SessionStatus;
  readonly nextStatus: SessionStatus;
  readonly view: SessionView;
}
