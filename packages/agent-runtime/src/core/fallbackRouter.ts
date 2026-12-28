import type { FailureCode, ProviderAvailability } from '../contract/run';
import { formatRemainingTime, type ProviderStateStore } from './providerState';

/**
 * 대칭형 폴백 라우팅 + 동적 정책 하네스 (`agent-core/llm/fallback.py` · `policy_harness.py` 대응).
 * - `createPolicyHarness(resolve)`: 주입은 한 번, 호출마다 최신 공급자·모델·타임아웃을 동적 resolve
 * - `createFallbackRouter()`: 주 공급자 사전 차단/쿼터 점검 → 실패 시 보조 공급자 1회 자동 전환 → 미설정 시 `FALLBACK_NOT_CONFIGURED` 반환
 */

export interface StructuredLlmCall {
  readonly prompt: string;
  readonly model?: string;
  readonly jsonSchema?: Readonly<Record<string, unknown>>;
  readonly timeoutSeconds?: number;
  readonly signal?: AbortSignal;
}

export interface StructuredLlmResult {
  readonly ok: boolean;
  readonly status: 'OK' | 'ERROR' | 'TIMEOUT';
  readonly provider: string;
  readonly model: string;
  readonly rawText?: string;
  readonly structuredOutput?: Readonly<Record<string, unknown>> | null;
  readonly error?: string;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly totalTokens?: number;
  readonly durationSeconds: number;
  readonly telemetry: Readonly<Record<string, unknown>>;
}

export interface StructuredLlmHarness {
  readonly name: string;
  readonly provider: string;
  readonly model: string;
  readonly timeoutSeconds: number;
  runStructured(call: StructuredLlmCall): Promise<StructuredLlmResult>;
}

const ELIGIBLE_MARKERS = ['quota', 'rate limit', 'auth', 'unauthorized', 'unavailable', 'timeout'];

export function classifyFailureCode(result: Pick<StructuredLlmResult, 'status' | 'error'>): FailureCode {
  const msg = (result.error ?? '').toLowerCase();
  if (msg.includes('quota') || msg.includes('rate limit')) return 'QUOTA_EXHAUSTED';
  if (msg.includes('auth') || msg.includes('unauthorized') || msg.includes('api key')) return 'AUTH_EXPIRED';
  if (result.status === 'TIMEOUT' || msg.includes('timeout')) return 'PROVIDER_TIMEOUT';
  return 'PROVIDER_UNAVAILABLE';
}

export function createPolicyHarness(resolve: () => StructuredLlmHarness): StructuredLlmHarness {
  return {
    name: 'runtime-policy',
    get provider() {
      return resolve().provider;
    },
    get model() {
      return resolve().model;
    },
    get timeoutSeconds() {
      return resolve().timeoutSeconds;
    },
    runStructured(call) {
      return resolve().runStructured(call);
    },
  };
}

export interface FallbackRouterOptions {
  readonly primary: StructuredLlmHarness;
  readonly fallback?: StructuredLlmHarness | null;
  readonly isFallbackConfigured?: () => boolean;
  readonly providerState?: ProviderStateStore;
  readonly checkPrimaryAvailability?: (model: string) => Promise<ProviderAvailability> | ProviderAvailability;
  readonly onRouteProgress?: (info: {
    readonly phase: 'routing' | 'running' | 'switched';
    readonly provider: string | null;
    readonly model: string | null;
    readonly routeReason: string;
    readonly fallbackFrom?: string | null;
  }) => void;
}

export function createFallbackRouter(options: FallbackRouterOptions): StructuredLlmHarness {
  const { primary, fallback, providerState, checkPrimaryAvailability, onRouteProgress } = options;
  const fallbackReady = () => Boolean(fallback && (options.isFallbackConfigured ? options.isFallbackConfigured() : true));

  const tryFallback = async (
    call: StructuredLlmCall,
    primaryCode: FailureCode,
    blockedUntil: string | null,
    routeReason: string,
    skippedPrimary: boolean,
    primaryResult?: StructuredLlmResult,
  ): Promise<StructuredLlmResult> => {
    if (fallback && fallbackReady() && !providerState?.isBlocked(fallback.provider)) {
      onRouteProgress?.({
        phase: skippedPrimary ? 'running' : 'switched',
        provider: fallback.provider,
        model: fallback.model,
        routeReason,
        fallbackFrom: skippedPrimary ? null : primary.provider,
      });
      const res = await fallback.runStructured({ ...call, model: fallback.model });
      if (res.ok) providerState?.recordSuccess(fallback.provider);
      else {
        const fbCode = classifyFailureCode(res);
        if (fbCode === 'QUOTA_EXHAUSTED' || fbCode === 'AUTH_EXPIRED' || fbCode === 'PROVIDER_TIMEOUT') {
          providerState?.recordFailure(fallback.provider, {
            code: fbCode,
            message: res.error,
            durationMs: fbCode === 'PROVIDER_TIMEOUT' ? 5 * 60 * 1000 : undefined,
          });
        }
      }
      return {
        ...res,
        telemetry: {
          ...res.telemetry,
          fallback_used: true,
          primary_provider: primary.provider,
          primary_failure_code: primaryCode,
          route_reason: routeReason,
          skipped_primary: skippedPrimary,
          ...(res.ok ? {} : { failure_code: classifyFailureCode(res) }),
        },
      };
    }

    onRouteProgress?.({ phase: 'running', provider: null, model: null, routeReason });
    const when = blockedUntil ? ` (${formatRemainingTime(blockedUntil)} 복구)` : '';
    const base: StructuredLlmResult = primaryResult ?? {
      ok: false,
      status: 'ERROR',
      provider: primary.provider,
      model: call.model ?? primary.model,
      error: `${primaryCode}: 기본 AI 공급자(${primary.provider})를 지금 사용할 수 없습니다${when}.`,
      durationSeconds: 0,
      telemetry: { provider: primary.provider, skipped_primary: true },
    };
    const configured = fallbackReady();
    return {
      ...base,
      telemetry: {
        ...base.telemetry,
        failure_code: configured ? 'PRIMARY_AND_FALLBACK_UNAVAILABLE' : 'FALLBACK_NOT_CONFIGURED',
        primary_failure_code: primaryCode,
        requires_action: configured ? undefined : 'configure_api',
        retryable: false,
        route_reason: routeReason,
        skipped_primary: skippedPrimary,
        ...(blockedUntil ? { primary_blocked_until: blockedUntil, primary_recovers_in: formatRemainingTime(blockedUntil) } : {}),
      },
    };
  };

  return {
    name: 'adaptive-routing-fallback',
    provider: primary.provider,
    model: primary.model,
    timeoutSeconds: primary.timeoutSeconds,

    async runStructured(call) {
      onRouteProgress?.({ phase: 'routing', provider: null, model: null, routeReason: 'evaluating' });

      // 1. 이미 차단된 주 공급자는 호출하지 않고 즉시 폴백
      const blockedUntil = providerState?.blockedUntil(primary.provider) ?? null;
      if (blockedUntil) {
        const code = (providerState?.blockReason(primary.provider) as FailureCode | null) ?? 'PROVIDER_UNAVAILABLE';
        return tryFallback(call, code, blockedUntil, 'primary_blocked', true);
      }

      // 2. 실행 전 쿼터 소진 점검
      const avail = checkPrimaryAvailability ? await checkPrimaryAvailability(call.model ?? primary.model) : null;
      if (avail?.exhausted) {
        return tryFallback(call, 'QUOTA_EXHAUSTED', avail.resetAt ?? null, 'primary_quota_exhausted', true);
      }

      // 3. 주 공급자 호출
      onRouteProgress?.({
        phase: 'running',
        provider: primary.provider,
        model: call.model ?? primary.model,
        routeReason: avail?.state === 'available' ? 'primary_available' : 'primary_default',
      });
      const res = await primary.runStructured(call);
      if (res.ok) {
        providerState?.recordSuccess(primary.provider);
        return { ...res, telemetry: { ...res.telemetry, fallback_used: false } };
      }

      const code = classifyFailureCode(res);
      let recordedUntil: string | null = null;
      if (providerState && (code === 'QUOTA_EXHAUSTED' || code === 'AUTH_EXPIRED' || code === 'PROVIDER_TIMEOUT')) {
        recordedUntil = providerState.recordFailure(primary.provider, {
          code,
          message: res.error,
          durationMs: code === 'PROVIDER_TIMEOUT' ? 5 * 60 * 1000 : undefined,
        }).blockedUntil;
      }

      const lowerErr = (res.error ?? '').toLowerCase();
      if (!ELIGIBLE_MARKERS.some((m) => lowerErr.includes(m)) && res.status !== 'TIMEOUT') {
        return { ...res, telemetry: { ...res.telemetry, failure_code: code } };
      }

      return tryFallback(call, code, recordedUntil, 'primary_failed', false, res);
    },
  };
}
