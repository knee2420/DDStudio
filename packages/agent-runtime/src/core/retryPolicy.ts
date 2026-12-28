import type { FailureCode, RetryDecision } from '../contract/run';

/**
 * 실패 코드와 시도 횟수로 다음 행동을 판정하는 단일 재시도/대기 정책 (`agent-core/runtime/policy.py` 대응).
 */

const NEEDS_CONFIGURATION = new Set<string>(['QUOTA_EXHAUSTED', 'AUTH_EXPIRED', 'FALLBACK_NOT_CONFIGURED']);
const TRANSIENT = new Set<string>(['PROVIDER_TIMEOUT', 'PROVIDER_UNAVAILABLE', 'INVALID_MODEL_OUTPUT']);

export interface RetryPolicy {
  readonly maxAttempts: number;
  decide(failureCode: FailureCode | string | null | undefined, attempt?: number): RetryDecision;
  isRetryable(failureCode: FailureCode | string | null | undefined): boolean;
}

export function createRetryPolicy(maxAttempts = 3): RetryPolicy {
  return {
    maxAttempts,

    decide(failureCode, attempt = 1) {
      if (failureCode && NEEDS_CONFIGURATION.has(failureCode)) {
        return 'wait_for_configuration';
      }
      if (failureCode && TRANSIENT.has(failureCode) && attempt < maxAttempts) {
        return 'retry';
      }
      return 'fail';
    },

    isRetryable(failureCode) {
      return Boolean(failureCode && TRANSIENT.has(failureCode));
    },
  };
}

export const DEFAULT_RETRY_POLICY = createRetryPolicy(3);
