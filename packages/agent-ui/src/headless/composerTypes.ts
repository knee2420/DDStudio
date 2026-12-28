/**
 * Full AI Composer · 멀티 세션 · 설정바 · 도구 카드 · 인라인 바 헤드리스 타입 (Markdown · Outline · Files · Resources 전용).
 */

export type ComposerPermissionMode = 'auto-stage' | 'ask' | 'plan';

export type ContextChipRole = 'target' | 'reference';

export interface ComposerContextChip {
  readonly id: string;
  readonly kind: 'markdown' | 'outline' | 'file' | 'folder' | 'selection' | 'resource' | 'skill';
  readonly label: string;
  readonly hint?: string;
  readonly role: ContextChipRole;
  readonly handle?: string;
  readonly pinnable?: boolean;
  readonly pinned?: boolean;
}

export interface ComposerEngineProvider {
  readonly id: string;
  readonly label: string;
  readonly models: readonly { readonly id: string; readonly name: string }[];
}

export interface ComposerWarmPoolState {
  readonly ready: number;
  readonly warming: number;
}

export interface ComposerEngineState {
  readonly provider: string;
  readonly model: string;
  readonly providers: readonly ComposerEngineProvider[];
  readonly offline?: boolean;
  readonly error?: string | null;
  readonly warmPool?: ComposerWarmPoolState;
}

export type ToolRiskLevel = 'read' | 'ui' | 'stage' | 'write';

export interface ToolEntityTarget {
  readonly kind: string;
  readonly id: string;
  readonly label?: string;
}

export interface RichToolMeta {
  readonly risk: ToolRiskLevel;
  readonly summary?: string;
  readonly server?: boolean;
  readonly async?: boolean;
  readonly targets?: readonly ToolEntityTarget[];
  readonly awaitingApproval?: boolean;
  readonly denied?: boolean;
  readonly durationMs?: number;
}

export interface TurnMeta {
  readonly model: string;
  readonly provider?: string;
  readonly firstTokenMs?: number;
  readonly durationMs?: number;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly cachedTokens?: number;
}

export type ComposerSessionStatus =
  | 'idle'
  | 'running'
  | 'queued'
  | 'awaiting_approval'
  | 'needs_review'
  | 'error'
  | 'interrupted';

export type ComposerSessionLifecycle = 'active' | 'anchor-lost' | 'completed';

export interface ComposerSessionItem {
  readonly key: string;
  readonly kind: 'main' | 'anchored';
  readonly title: string;
  readonly instruction?: string;
  readonly anchorLabel?: string;
  readonly anchorSurface?: 'markdown' | 'outline' | 'files';
  readonly status: ComposerSessionStatus;
  readonly lifecycle: ComposerSessionLifecycle;
  readonly unread: boolean;
  readonly reviewCount: number;
  readonly queuedCount?: number;
  readonly createdAt: string;
  readonly completedAt?: string;
}

export interface BackgroundJobItem {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly status: 'queued' | 'running' | 'done' | 'error' | 'cancelled';
  readonly progress?: number;
  readonly detail?: string;
  readonly badge?: string;
  readonly onOpen?: () => void;
  readonly onStop?: () => void;
}

export interface SessionToastItem {
  readonly id: string;
  readonly sessionKey: string;
  readonly title: string;
  readonly message: string;
  readonly tone: 'done' | 'attention' | 'error';
}

export interface CompletionConfirmState {
  readonly sessionKey: string;
  readonly title: string;
  readonly reviewCount: number;
}

export type TabContextMode = 'active-group' | 'manual' | 'off';

export interface OpenTabEntry {
  readonly tabId: string;
  readonly path: string;
  readonly title: string;
  readonly active?: boolean;
}

export interface OpenTabGroup {
  readonly id: string;
  readonly title: string;
  readonly color: string;
  readonly active?: boolean;
  readonly tabs: readonly OpenTabEntry[];
}

export type EditorScopeKind = 'markdown' | 'outline';
export type EditorScopeMode = 'selection' | 'section' | 'document' | 'off';

export interface WorkspaceFolderItem {
  readonly path: string;
  readonly name: string;
  readonly fileCount: number;
}

export interface ComposerSettingsState {
  readonly tabContextMode: TabContextMode;
  readonly tabGroups: readonly OpenTabGroup[];
  readonly ungroupedTabs: readonly OpenTabEntry[];
  readonly selectedTabPaths: readonly string[];
  readonly scopeKind: EditorScopeKind;
  readonly scopeMode: EditorScopeMode;
  readonly pinnedScopeLabel?: string | null;
  readonly activeDocumentLabel?: string | null;
  readonly sourcesOn: boolean;
  readonly workspaceFolders: readonly WorkspaceFolderItem[];
  readonly selectedResourceFolders: readonly string[];
  readonly externalFolders: readonly string[];
}

export interface SkillStripItem {
  readonly id: string;
  readonly title: string;
  readonly status: 'ready' | 'indexing' | 'queued' | 'stale';
  readonly progress?: number;
  readonly excluded?: boolean;
}

export interface InlineQuickAction {
  readonly id: string;
  readonly label: string;
  readonly instruction: string;
}

export const DEFAULT_INLINE_QUICK_ACTIONS: readonly InlineQuickAction[] = [
  { id: 'summarize', label: '요약', instruction: '선택한 영역의 핵심 내용만 간결하게 요약해 줘' },
  { id: 'polish', label: '다듬기', instruction: '선택한 영역의 문장과 흐름을 더 명확하고 자연스럽게 다듬어 줘' },
  { id: 'evidence', label: '근거 보강', instruction: '선택한 영역의 주장에 맞는 리소스 근거와 출처를 확인해 보강해 줘' },
  { id: 'expand', label: '확장', instruction: '선택한 영역의 내용을 맥락에 맞게 더 구체적으로 확장해 줘' },
  { id: 'translate', label: '영문 번역', instruction: '선택한 영역을 자연스러운 영어로 번역해 줘' },
];
