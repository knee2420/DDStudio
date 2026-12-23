import type { AgentErrorCode, AgentEvent, AgentProvider, Approve, ToolDefinition } from '../contract/types';
import { createProviderRegistry } from './registry';
import { bindTools } from './tools';

export interface AgentRuntimeOptions {
  providers: readonly AgentProvider[];
  tools?: readonly ToolDefinition[];
  /** 상태를 바꾸는 도구를 실행해도 되는지 묻는다. 주지 않으면 모두 거절한다 */
  approve?: Approve;
}

export interface RunRequest {
  providerId: string;
  sessionId: string;
  prompt: string;
}

export interface AgentRun {
  /** 한 번만 돌 수 있다 */
  events: AsyncIterable<AgentEvent>;
  cancel(): void;
}

export function createAgentRuntime({ providers, tools = [], approve = async () => false }: AgentRuntimeOptions) {
  const registry = createProviderRegistry(providers);
  const active = new Map<string, AbortController>();
  const failure = (code: AgentErrorCode, message: string): AgentEvent => ({ type: 'error', code, message });

  async function* execute(request: RunRequest, abort: AbortController): AsyncGenerator<AgentEvent, void> {
    const { signal } = abort;
    const provider = registry.get(request.providerId);
    if (!provider) return yield failure('unknown_provider', `모르는 provider: ${request.providerId}`);
    if (active.has(request.sessionId)) return yield failure('busy', '이 대화는 이미 실행 중입니다');
    active.set(request.sessionId, abort);

    // provider가 취소에 늦게 반응해도 바로 끝낸다
    let onAbort = () => {};
    const aborted = new Promise<'aborted'>((resolve) => {
      onAbort = () => resolve('aborted');
      signal.addEventListener('abort', onAbort);
      if (signal.aborted) onAbort();
    });
    let iterator: AsyncIterator<AgentEvent> | undefined;
    try {
      const bound = bindTools(tools, { sessionId: request.sessionId, signal, approve });
      iterator = provider.run({ sessionId: request.sessionId, prompt: request.prompt, tools: bound, signal })[Symbol.asyncIterator]();
      for (;;) {
        const next = await Promise.race([iterator.next(), aborted]);
        if (next === 'aborted' || signal.aborted) return yield failure('cancelled', '취소했습니다');
        if (next.done) return yield { type: 'done' };
        yield next.value;
      }
    } catch (error) {
      if (signal.aborted) return yield failure('cancelled', '취소했습니다');
      yield failure('provider_failed', error instanceof Error ? error.message : String(error));
    } finally {
      signal.removeEventListener('abort', onAbort);
      abort.abort();
      iterator?.return?.()?.catch(() => undefined);
      active.delete(request.sessionId);
    }
  }

  return {
    providerIds: registry.ids,
    run(request: RunRequest): AgentRun {
      const abort = new AbortController();
      return { events: execute(request, abort), cancel: () => abort.abort() };
    },
    /** 앱을 끌 때 실행 중인 것을 모두 멈춘다 */
    cancelAll() {
      for (const abort of active.values()) abort.abort();
    },
  };
}
export type AgentRuntime = ReturnType<typeof createAgentRuntime>;
