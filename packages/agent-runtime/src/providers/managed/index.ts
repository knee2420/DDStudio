import type { QuotaSnapshot } from '../../contract/backend';
import type { AgentProvider } from '../../contract/types';

export interface ManagedGatewayResponse {
  chunks: readonly string[];
  thought?: string;
  usage: { input: number; output: number; cached?: number };
  costUsd?: number;
  quota?: Partial<QuotaSnapshot>;
  denial?: { code: 'quota_exceeded' | 'auth_failed' | 'rate_limited'; message: string };
}

export interface ManagedProviderOptions {
  id?: string;
  defaultModel?: string;
  /** 회사 게이트웨이 호출 함수 (실제 환경에서는 HTTP 스트림, 스토리북/테스트에서는 목 게이트웨이 주입) */
  invoke: (params: {
    sessionId: string;
    model: string;
    prompt: string;
    instruction?: string;
    signal: AbortSignal;
  }) => Promise<ManagedGatewayResponse>;
  onQuotaUpdate?: (quota: Partial<QuotaSnapshot>) => void;
}

/**
 * 우리 회사 제공 Managed API Provider.
 * 게이트웨이 인증 · 서버 측 할당량(Quota) 동기화 · 플랜 한도 초과(denial) 코드를 표준화한다.
 */
export function createManagedProvider(options: ManagedProviderOptions): AgentProvider {
  return {
    id: options.id ?? 'managed',
    async *run({ sessionId, prompt, model, instruction, signal }) {
      const targetModel = model ?? options.defaultModel ?? 'managed/gemini-4-neon';
      const result = await options.invoke({ sessionId, model: targetModel, prompt, instruction, signal });

      if (result.quota) options.onQuotaUpdate?.(result.quota);
      if (result.denial) {
        const err = new Error(result.denial.message) as Error & { code: string };
        err.code = result.denial.code;
        throw err;
      }
      if (result.thought) yield { type: 'thought', delta: result.thought };
      for (const delta of result.chunks) {
        if (signal.aborted) return;
        yield { type: 'text', delta };
      }
      yield { type: 'usage', model: targetModel, usage: result.usage, cost: result.costUsd };
    },
  };
}
