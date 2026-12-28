/** 에이전트 실행 생애주기 · 재시도 정책 · 대기 토큰(Agreement) · 폴백 · ReAct 루프 계약. */

export type FailureCode =
  | 'QUOTA_EXHAUSTED'
  | 'AUTH_EXPIRED'
  | 'FALLBACK_NOT_CONFIGURED'
  | 'PRIMARY_AND_FALLBACK_UNAVAILABLE'
  | 'PROVIDER_TIMEOUT'
  | 'PROVIDER_UNAVAILABLE'
  | 'INVALID_MODEL_OUTPUT'
  | 'AGENT_EXECUTION_FAILED'
  | 'AGENT_RUN_INTERRUPTED'
  | 'AGENT_RESULT_UNRECORDABLE';

export type RetryDecision = 'retry' | 'wait_for_configuration' | 'wait_for_approval' | 'fail';

export type AgreementKind = 'configure_api' | 'confirm_cost' | 'resume_run';

export type AgreementStatus = 'pending' | 'approved' | 'rejected';

export interface Agreement {
  readonly agreementId: string;
  readonly kind: AgreementKind;
  readonly status: AgreementStatus;
  readonly runId?: string | null;
  readonly docId?: string | null;
  readonly reason: string;
  readonly createdAt: string;
  readonly decidedAt?: string | null;
}

export type ManagedRunStatus =
  | 'queued'
  | 'running'
  | 'waiting_for_configuration'
  | 'waiting_for_approval'
  | 'succeeded'
  | 'failed';

export interface ManagedRunInput {
  readonly useCase: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly docId?: string | null;
}

export interface ManagedRunCost {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cachedTokens?: number;
  readonly costUsd: number;
}

export interface ManagedRunEvent {
  readonly type: 'queued' | 'started' | 'progressed' | 'waiting' | 'resumed' | 'cost_recorded' | 'succeeded' | 'failed';
  readonly timestamp: string;
  readonly agentName?: string;
  readonly traceId?: string | null;
  readonly docId?: string | null;
  readonly status?: ManagedRunStatus;
  readonly agreementId?: string | null;
  readonly errorCode?: string | null;
  readonly detail?: Readonly<Record<string, unknown>>;
  readonly result?: Readonly<Record<string, unknown>>;
  readonly cost?: ManagedRunCost;
}

export interface ManagedRun {
  readonly runId: string;
  readonly agentName: string;
  readonly status: ManagedRunStatus;
  readonly traceId?: string | null;
  readonly docId?: string | null;
  readonly agreementId?: string | null;
  readonly errorCode?: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly totalCost: ManagedRunCost;
  readonly result?: Readonly<Record<string, unknown>>;
  readonly events: readonly ManagedRunEvent[];
}

export interface ProviderBlockEntry {
  readonly providerId: string;
  readonly blockedUntil: string;
  readonly reason: string;
  readonly recordedAt: string;
}

export interface ProviderAvailability {
  readonly state: 'available' | 'exhausted' | 'unknown';
  readonly exhausted: boolean;
  readonly remainingPercent?: number;
  readonly resetAt?: string;
}

export interface RunLedgerEntry {
  readonly runId: string;
  readonly docId?: string | null;
  readonly taskName: string;
  readonly provider: string;
  readonly model: string;
  readonly status: 'SUCCESS' | 'FAILED' | 'CANCELLED' | 'WAITING';
  readonly failureCode?: string | null;
  readonly durationSeconds: number;
  readonly cost: ManagedRunCost;
}

export interface ReActStepRecord {
  readonly step: number;
  readonly thought: string;
  readonly action: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly ok: boolean;
  readonly observation: Readonly<Record<string, unknown>>;
  readonly durationMs: number;
}

export interface ReActLoopConfig {
  readonly maxSteps?: number;
  readonly maxSeconds?: number;
  readonly maxConsecutiveLlmFailures?: number;
  readonly fullHistorySteps?: number;
  readonly observationChars?: number;
  readonly oldObservationChars?: number;
  readonly skillChars?: number;
}

export type ReActLoopStatus = 'finished' | 'max_steps' | 'timeout' | 'cancelled' | 'llm_failed';

export interface ReActLoopResult {
  readonly status: ReActLoopStatus;
  readonly steps: readonly ReActStepRecord[];
  readonly final: Readonly<Record<string, unknown>> | null;
  readonly llmCalls: number;
  readonly totalTokens: number;
  readonly durationSeconds: number;
}
