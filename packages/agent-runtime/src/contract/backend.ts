import { z } from 'zod';

/** 사용자가 선택할 수 있는 3가지 실행 백엔드 계층 */
export const BackendModeSchema = z.enum(['acp', 'byok', 'managed']);
export type BackendMode = z.infer<typeof BackendModeSchema>;

export type ModelRole = 'orchestrator' | 'specialist' | 'lightweight' | 'verifier';

export interface ModelSpec {
  id: string;
  label: string;
  providerId: string;
  backend: BackendMode;
  contextWindow: number;
  /** 1M 토큰 기준 단가 (USD). 무료/ACP 구독이면 0 */
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  capabilities: {
    tools: boolean;
    vision: boolean;
    reasoning: boolean;
    streaming: boolean;
  };
  recommendedRoles: readonly ModelRole[];
}

export interface BackendSelection {
  mode: BackendMode;
  providerId: string;
  modelId: string;
  /** ACP 전용: 외부 에이전트 프로파일 (예: antigravity, claude-code, codex, gemini-cli) */
  acpAgent?: string;
  /** BYOK 전용: 커스텀 baseUrl 등 */
  baseUrl?: string;
  /** 장애·429 시 폴백 체인 */
  fallbackChain?: readonly { providerId: string; modelId: string }[];
}

export interface QuotaSnapshot {
  source: BackendMode;
  updatedAt: number;
  usedTokens: number;
  usedCostUsd: number;
  usedRounds: number;
  /** null이면 무제한 또는 미제공 */
  remainingTokens: number | null;
  remainingCostUsd: number | null;
  remainingRounds: number | null;
  rpmRemaining?: number | null;
  tpmRemaining?: number | null;
  retryAfterMs?: number | null;
  status: 'ok' | 'warning' | 'exceeded';
}

export interface CredentialResolver {
  resolve(providerId: string): Promise<string | undefined>;
}
