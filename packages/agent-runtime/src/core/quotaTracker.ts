import type { BackendMode, ModelSpec, QuotaSnapshot } from '../contract/backend';
import type { TaskLimits } from '../contract/task';
import type { TokenUsage } from '../contract/types';

export interface QuotaTrackerOptions {
  mode?: BackendMode;
  limits?: TaskLimits;
  /** 경고 표시 임계 비율 (기본 0.8 = 80%) */
  warningThreshold?: number;
  lookupModel?: (modelId: string) => ModelSpec | undefined;
}

export interface RateLimitHeaders {
  rpmRemaining?: number | null;
  tpmRemaining?: number | null;
  retryAfterMs?: number | null;
}

/** HTTP 응답 헤더에서 Rate Limit 잔량과 Retry-After를 추출한다 */
export function parseRateLimitHeaders(headers: Record<string, string | undefined>): RateLimitHeaders {
  const get = (key: string) => {
    const entry = Object.entries(headers).find(([k]) => k.toLowerCase() === key.toLowerCase());
    return entry?.[1];
  };
  const num = (value: string | undefined) => {
    if (!value) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const retrySec = num(get('retry-after'));
  return {
    rpmRemaining: num(get('x-ratelimit-remaining-requests')),
    tpmRemaining: num(get('x-ratelimit-remaining-tokens')),
    retryAfterMs: retrySec !== null ? retrySec * 1000 : null,
  };
}

export function createQuotaTracker(options: QuotaTrackerOptions = {}) {
  let mode: BackendMode = options.mode ?? 'byok';
  let limits: TaskLimits = { ...options.limits };
  const warningThreshold = options.warningThreshold ?? 0.8;

  let usedInput = 0;
  let usedOutput = 0;
  let usedCached = 0;
  let usedReasoning = 0;
  let usedCostUsd = 0;
  let usedRounds = 0;
  let rateLimits: RateLimitHeaders = {};
  let serverRemainingTokens: number | null = null;
  let serverRemainingCostUsd: number | null = null;

  const calculateCost = (usage: TokenUsage, modelId?: string): number => {
    const spec = modelId ? options.lookupModel?.(modelId) : undefined;
    if (!spec) return 0;
    const billableInput = Math.max(0, usage.input - (usage.cached ?? 0) * 0.75);
    return (billableInput / 1_000_000) * spec.inputPricePerMillion + (usage.output / 1_000_000) * spec.outputPricePerMillion;
  };

  return {
    setMode(next: BackendMode): void {
      mode = next;
    },
    setLimits(next: TaskLimits): void {
      limits = { ...next };
    },
    recordUsage(usage: TokenUsage, modelId?: string): { costUsd: number; snapshot: QuotaSnapshot } {
      usedInput += usage.input;
      usedOutput += usage.output;
      usedCached += usage.cached ?? 0;
      usedReasoning += usage.reasoning ?? 0;
      usedRounds += 1;
      const costUsd = calculateCost(usage, modelId);
      usedCostUsd += costUsd;
      return { costUsd, snapshot: this.snapshot() };
    },
    applyRateLimitHeaders(headers: Record<string, string | undefined>): void {
      rateLimits = { ...rateLimits, ...parseRateLimitHeaders(headers) };
    },
    /** ACP `quota/status_update`나 회사 Managed API 응답의 잔여량을 반영한다 */
    applyRemoteQuota(remote: { remainingTokens?: number | null; remainingCostUsd?: number | null; rpmRemaining?: number | null; tpmRemaining?: number | null }): void {
      if (remote.remainingTokens !== undefined) serverRemainingTokens = remote.remainingTokens;
      if (remote.remainingCostUsd !== undefined) serverRemainingCostUsd = remote.remainingCostUsd;
      if (remote.rpmRemaining !== undefined) rateLimits.rpmRemaining = remote.rpmRemaining;
      if (remote.tpmRemaining !== undefined) rateLimits.tpmRemaining = remote.tpmRemaining;
    },
    reset(): void {
      usedInput = 0;
      usedOutput = 0;
      usedCached = 0;
      usedReasoning = 0;
      usedCostUsd = 0;
      usedRounds = 0;
      rateLimits = {};
      serverRemainingTokens = null;
      serverRemainingCostUsd = null;
    },
    totals(): { tokens: TokenUsage; costUsd: number; rounds: number } {
      return {
        tokens: { input: usedInput, output: usedOutput, cached: usedCached, reasoning: usedReasoning },
        costUsd: Number(usedCostUsd.toFixed(6)),
        rounds: usedRounds,
      };
    },
    snapshot(): QuotaSnapshot {
      const usedTokens = usedInput + usedOutput;
      const remainingTokens = serverRemainingTokens ?? (limits.maxTokens != null ? Math.max(0, limits.maxTokens - usedTokens) : null);
      const remainingCostUsd = serverRemainingCostUsd ?? (limits.costUsd != null ? Math.max(0, Number((limits.costUsd - usedCostUsd).toFixed(6))) : null);
      const remainingRounds = limits.rounds != null ? Math.max(0, limits.rounds - usedRounds) : null;

      let status: QuotaSnapshot['status'] = 'ok';
      const exceeded =
        (remainingTokens !== null && remainingTokens <= 0) ||
        (remainingCostUsd !== null && remainingCostUsd <= 0) ||
        (remainingRounds !== null && remainingRounds <= 0) ||
        (rateLimits.rpmRemaining !== undefined && rateLimits.rpmRemaining !== null && rateLimits.rpmRemaining <= 0);

      const warning =
        (limits.maxTokens != null && limits.maxTokens > 0 && usedTokens / limits.maxTokens >= warningThreshold) ||
        (limits.costUsd != null && limits.costUsd > 0 && usedCostUsd / limits.costUsd >= warningThreshold) ||
        (limits.rounds != null && limits.rounds > 0 && usedRounds / limits.rounds >= warningThreshold);

      if (exceeded) status = 'exceeded';
      else if (warning) status = 'warning';

      return {
        source: mode,
        updatedAt: Date.now(),
        usedTokens,
        usedCostUsd: Number(usedCostUsd.toFixed(6)),
        usedRounds,
        remainingTokens,
        remainingCostUsd,
        remainingRounds,
        rpmRemaining: rateLimits.rpmRemaining ?? null,
        tpmRemaining: rateLimits.tpmRemaining ?? null,
        retryAfterMs: rateLimits.retryAfterMs ?? null,
        status,
      };
    },
  };
}
export type QuotaTracker = ReturnType<typeof createQuotaTracker>;
