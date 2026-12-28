export type ContextRole = 'system' | 'rule' | 'edit' | 'verify' | 'reference' | 'material';

export interface ContextItem<Meta extends Record<string, unknown> = Record<string, unknown>> {
  id: string;
  /** 확장 가능한 컨텍스트 종류 (예: document, ast_symbol, outline_node, pdf_source, git_diff, mark, evidence ...) */
  kind: string;
  role: ContextRole;
  title: string;
  /** 높을수록 예산 경쟁에서 우선 포함 (0 ~ 100) */
  priority: number;
  /** true면 예산 한도 안에서 최우선 고정 */
  pinned?: boolean;
  /** 프롬프트 캐시 대상 안정 구간 여부 */
  stable?: boolean;
  uri?: string;
  /** 이미 해석된 본문이 있으면 바로 사용, 없으면 kind에 맞는 ContextResolver가 로드 */
  content?: string;
  meta?: Meta;
}

export interface ContextBudget {
  maxTokens: number;
  reserveOutputTokens: number;
  /** 각 구간별 비중 상한 (0~1) */
  ratios?: {
    system?: number;
    rules?: number;
    skills?: number;
    context?: number;
    history?: number;
  };
}

export interface ContextResolverResult {
  content: string;
  summary?: string;
  metadata?: Record<string, unknown>;
}

export interface ContextResolver<Meta extends Record<string, unknown> = Record<string, unknown>> {
  readonly kind: string;
  readonly label: string;
  readonly description?: string;
  resolve(item: ContextItem<Meta>, signal?: AbortSignal): Promise<ContextResolverResult> | ContextResolverResult;
}

export interface ResolvedContextEntry {
  id: string;
  kind: string;
  role: ContextRole;
  title: string;
  priority: number;
  status: 'included' | 'truncated' | 'dropped';
  tokens: number;
  originalTokens: number;
  stable: boolean;
  content: string;
  reason?: string;
}

export interface ContextCachePlan {
  stablePrefixTokens: number;
  volatileSuffixTokens: number;
  estimatedCacheRatio: number;
  stableIds: readonly string[];
  volatileIds: readonly string[];
}

export interface ContextPack {
  totalTokens: number;
  budgetTokens: number;
  entries: readonly ResolvedContextEntry[];
  cachePlan: ContextCachePlan;
  compactedHistoryCount: number;
  droppedIds: readonly string[];
  renderedSystem: string;
  renderedContext: string;
}

export interface HistoryTurn {
  id: string;
  role: 'user' | 'assistant' | 'tool';
  text: string;
  thought?: string;
  anchored?: boolean;
}
