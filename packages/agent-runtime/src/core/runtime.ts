import type { ContextPack, HistoryTurn } from '../contract/context';
import type { RuntimeObserver } from '../contract/telemetry';
import type { OnExchange } from '../contract/trace';
import type { SessionConflictPolicy, SteerMessage, TaskLifecycleState, TaskUsage } from '../contract/task';
import type { AgentErrorCode, AgentEvent, AgentProvider, Approve, ToolDefinition } from '../contract/types';
import { createHookRunner, type RuntimeHook } from './hooks';
import type { QuotaTracker } from './quotaTracker';
import { createProviderRegistry } from './registry';
import { bindTools } from './tools';

export interface AgentRuntimeOptions {
  providers: readonly AgentProvider[];
  tools?: readonly ToolDefinition[];
  /** 상태를 바꾸는 도구를 실행해도 되는지 묻는다. 주지 않으면 모두 거절한다 */
  approve?: Approve;
  /** 같은 세션에 실행이 겹칠 때 동작 (기본: 'reject' — busy 반환) */
  sessionPolicy?: SessionConflictPolicy;
  /** status 상태 전이 이벤트를 스트림에 포함할지 여부 (기본: false) */
  emitStatusEvents?: boolean;
  hooks?: readonly RuntimeHook[];
  observer?: RuntimeObserver;
  quota?: QuotaTracker;
}

export interface RunRequest {
  providerId: string;
  sessionId: string;
  prompt: string;
  /** 앞에 오간 말. 오래된 것이 앞 */
  history?: readonly HistoryTurn[];
  /** 실행 단위 모델 오버라이드 (Hot-switch) */
  model?: string;
  /** 추론 강도 오버라이드 */
  reasoningEffort?: string;
  /** 프로파일·컨텍스트가 조립한 시스템 지시문 */
  instruction?: string;
  /** 실행 단위 동적 도구 목록 (주지 않으면 런타임 기본 tools 사용) */
  tools?: readonly ToolDefinition[];
  maxModelCalls?: number;
  contextPack?: ContextPack;
  profileId?: string;
  onExchange?: OnExchange;
  requestInteraction?: (kind: string, payload: unknown) => Promise<unknown>;
}

export interface AgentRun {
  /** 한 번만 돌 수 있다 */
  events: AsyncIterable<AgentEvent>;
  /** 즉시 강제 중단 */
  cancel(): void;
  /** 현재 스텝만 마무리하고 안전 정지 */
  stop(): void;
  /** 실행 중 방향 수정 지시 주입 */
  steer(text: string, when?: 'now' | 'after'): void;
  /** 주입했지만 모델이 아직 받지 못한 지시. 끝난 뒤에 남아 있으면 이어서 전해야 한다 */
  pendingSteers(): readonly SteerMessage[];
  /** 일시정지 / 재개 */
  pause(): void;
  resume(): void;
  /** 현재 Task 상태 */
  state(): TaskLifecycleState;
  /** 현재까지의 사용량 */
  usage(): TaskUsage;
}

interface ActiveRunControl {
  abort: AbortController;
  steer: (text: string, when?: 'now' | 'after') => void;
  done: Promise<void>;
}

export function createAgentRuntime({
  providers,
  tools = [],
  approve = async () => false,
  sessionPolicy = 'reject',
  emitStatusEvents = false,
  hooks = [],
  observer,
  quota,
}: AgentRuntimeOptions) {
  const registry = createProviderRegistry(providers);
  const hookRunner = createHookRunner(hooks);
  const active = new Map<string, ActiveRunControl>();
  const failure = (code: AgentErrorCode, message: string): AgentEvent => ({ type: 'error', code, message });
  let steerSeq = 0;

  function createRunHandle(request: RunRequest): AgentRun {
    const abort = new AbortController();
    let lifecycle: TaskLifecycleState = 'queued';
    let stopRequested = false;
    let paused = false;
    let resumeGate: (() => void) | null = null;
    const additions: SteerMessage[] = [];
    const startedAt = Date.now();
    let rounds = 0;
    let inputTokens = 0;
    let outputTokens = 0;
    let cachedTokens = 0;
    let reasoningTokens = 0;
    let costUsd = 0;

    let resolveDone = () => {};
    const done = new Promise<void>((resolve) => {
      resolveDone = resolve;
    });

    const waitIfPaused = async (signal: AbortSignal): Promise<void> => {
      while (paused && !signal.aborted) {
        await new Promise<void>((resolve) => {
          const onAbort = () => resolve();
          signal.addEventListener('abort', onAbort, { once: true });
          resumeGate = () => {
            signal.removeEventListener('abort', onAbort);
            resolve();
          };
        });
      }
    };

    const steer = (text: string, when: 'now' | 'after' = 'after') => {
      additions.push({ id: `steer-${++steerSeq}`, text, when, at: Date.now() });
    };

    async function* execute(): AsyncGenerator<AgentEvent, void> {
      const { signal } = abort;
      const provider = registry.get(request.providerId);
      if (!provider) {
        lifecycle = 'failed';
        return yield failure('unknown_provider', `모르는 provider: ${request.providerId}`);
      }

      const existing = active.get(request.sessionId);
      if (existing) {
        if (sessionPolicy === 'reject') {
          lifecycle = 'failed';
          return yield failure('busy', '이 대화는 이미 실행 중입니다');
        }
        if (sessionPolicy === 'steer') {
          existing.steer(request.prompt, 'now');
          lifecycle = 'done';
          return yield { type: 'done' };
        }
        // sessionPolicy === 'queue'
        await Promise.race([
          existing.done,
          new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true })),
        ]);
        if (signal.aborted) {
          lifecycle = 'cancelled';
          return yield failure('cancelled', '취소했습니다');
        }
      }

      active.set(request.sessionId, { abort, steer, done });
      lifecycle = 'running';
      const hookCtx = {
        sessionId: request.sessionId,
        providerId: request.providerId,
        model: request.model,
        profileId: request.profileId,
        prompt: request.prompt,
      };
      observer?.onRunStart?.({ sessionId: request.sessionId, providerId: request.providerId, model: request.model, profileId: request.profileId });

      // provider가 취소에 늦게 반응해도 바로 끝낸다
      let onAbort = () => {};
      const aborted = new Promise<'aborted'>((resolve) => {
        onAbort = () => resolve('aborted');
        signal.addEventListener('abort', onAbort);
        if (signal.aborted) onAbort();
      });

      let iterator: AsyncIterator<AgentEvent> | undefined;
      let outcome: { ok: boolean; errorCode?: AgentErrorCode } = { ok: true };
      try {
        if (emitStatusEvents) yield { type: 'status', state: 'running' };
        await hookRunner.runBefore(hookCtx);

        const activeTools = hookRunner.filterTools(hookCtx, request.tools ?? tools);
        const bound = bindTools(activeTools, {
          sessionId: request.sessionId,
          signal,
          approve,
          observer,
          onApprovalState: (waiting) => {
            lifecycle = waiting ? 'waiting_approval' : paused ? 'paused' : 'running';
          },
        });

        iterator = provider
          .run({
            sessionId: request.sessionId,
            prompt: request.prompt,
            history: request.history,
            tools: bound,
            signal,
            model: request.model,
            reasoningEffort: request.reasoningEffort,
            instruction: request.instruction,
            maxModelCalls: request.maxModelCalls,
            contextPack: request.contextPack,
            profileId: request.profileId,
            shouldStop: () => stopRequested,
            takeAdditions: () => additions.splice(0),
            onExchange: request.onExchange,
            requestInteraction: request.requestInteraction,
          })
          [Symbol.asyncIterator]();

        for (;;) {
          await waitIfPaused(signal);
          const next = await Promise.race([iterator.next(), aborted]);
          if (next === 'aborted' || signal.aborted) {
            lifecycle = 'cancelled';
            outcome = { ok: false, errorCode: 'cancelled' };
            return yield failure('cancelled', '취소했습니다');
          }
          if (next.done) {
            lifecycle = stopRequested ? 'stopped' : 'done';
            if (emitStatusEvents) yield { type: 'status', state: lifecycle };
            return yield { type: 'done' };
          }
          const event = next.value;
          if (event.type === 'usage') {
            rounds += 1;
            inputTokens += event.usage.input;
            outputTokens += event.usage.output;
            cachedTokens += event.usage.cached ?? 0;
            reasoningTokens += event.usage.reasoning ?? 0;
            const recorded = quota?.recordUsage(event.usage, event.model ?? request.model);
            costUsd += event.cost ?? recorded?.costUsd ?? 0;
            observer?.onUsage?.({ sessionId: request.sessionId, model: event.model ?? request.model, usage: event.usage, costUsd: event.cost ?? recorded?.costUsd });
          }
          hookRunner.emitEvent(hookCtx, event);
          yield event;

          // 안전 정지(Graceful Stop): 도구 결과/턴 경계에서 자연스럽게 종료한다
          if (stopRequested && (event.type === 'tool_result' || event.type === 'usage')) {
            lifecycle = 'stopped';
            if (emitStatusEvents) yield { type: 'status', state: 'stopped', detail: '안전 정지됨' };
            return yield { type: 'done' };
          }
        }
      } catch (error) {
        if (signal.aborted) {
          lifecycle = 'cancelled';
          outcome = { ok: false, errorCode: 'cancelled' };
          yield failure('cancelled', '취소했습니다');
        } else {
          lifecycle = 'failed';
          const code = inferErrorCode(error);
          outcome = { ok: false, errorCode: code };
          yield failure(code, error instanceof Error ? error.message : String(error));
        }
      } finally {
        signal.removeEventListener('abort', onAbort);
        abort.abort();
        iterator?.return?.()?.catch(() => undefined);
        active.delete(request.sessionId);
        resolveDone();
        await hookRunner.runAfter(hookCtx, outcome);
        observer?.onRunEnd?.({ sessionId: request.sessionId, providerId: request.providerId, state: lifecycle, durationMs: Date.now() - startedAt });
      }
    }

    return {
      events: execute(),
      cancel: () => {
        paused = false;
        resumeGate?.();
        abort.abort();
      },
      stop: () => {
        stopRequested = true;
      },
      steer,
      pendingSteers: () => [...additions],
      pause: () => {
        if (lifecycle === 'running') {
          paused = true;
          lifecycle = 'paused';
        }
      },
      resume: () => {
        if (paused) {
          paused = false;
          lifecycle = 'running';
          const gate = resumeGate;
          resumeGate = null;
          gate?.();
        }
      },
      state: () => lifecycle,
      usage: () => ({
        elapsedMs: Date.now() - startedAt,
        rounds,
        costUsd: Number(costUsd.toFixed(6)),
        tokens: { input: inputTokens, output: outputTokens, cached: cachedTokens, reasoning: reasoningTokens },
      }),
    };
  }

  return {
    providerIds: registry.ids,
    hooks: hookRunner,
    run(request: RunRequest): AgentRun {
      return createRunHandle(request);
    },
    /** 앱을 끌 때 실행 중인 것을 모두 멈춘다 */
    cancelAll() {
      for (const entry of active.values()) entry.abort.abort();
    },
  };
}
export type AgentRuntime = ReturnType<typeof createAgentRuntime>;

function inferErrorCode(error: unknown): AgentErrorCode {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = String((error as { code?: unknown }).code);
    if (['quota_exceeded', 'rate_limited', 'auth_failed', 'timeout', 'cancelled', 'stopped'].includes(code)) {
      return code as AgentErrorCode;
    }
  }
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  if (message.includes('429') || message.includes('rate limit')) return 'rate_limited';
  if (message.includes('quota')) return 'quota_exceeded';
  if (message.includes('401') || message.includes('unauthorized') || message.includes('api key')) return 'auth_failed';
  if (message.includes('timeout')) return 'timeout';
  return 'provider_failed';
}
