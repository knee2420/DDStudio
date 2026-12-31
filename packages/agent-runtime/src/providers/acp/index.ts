import {
  agent as createAcpAgentApp,
  client as createAcpClientApp,
  methods,
  PROTOCOL_VERSION,
  type AgentApp,
  type McpServer,
  type SessionNotification,
} from '@agentclientprotocol/sdk';
import type { HistoryTurn } from '../../contract/context';
import type { OnExchange } from '../../contract/trace';
import type { AgentProvider, BoundTool, ProviderEvent, TokenUsage } from '../../contract/types';
import { isAuthRequired, open, timerOf, type AcpConnectionOptions } from './connection';
import { readQuota, type AcpQuotaPool } from './quota';

export { inspectAcpAccount, signInAcpAccount, signOutAcpAccount, type AcpAccount, type AcpAccountOptions, type AcpAccountReport, type AcpSignInMethod } from './account';
export { isAuthRequired, type AcpConnectionOptions, type AcpStep, type AcpTarget } from './connection';
export type { AcpQuotaMeter, AcpQuotaPool } from './quota';

export interface AcpPermissionRequest {
  title?: string;
  input?: unknown;
  options: readonly { optionId: string; name: string; kind: string }[];
}

export interface AcpProviderOptions extends AcpConnectionOptions {
  id?: string;
  /** ACP `session/request_permission` 처리기. 이것도 `requestInteraction`도 없으면 허락하지 않는다 */
  onPermission?: (params: AcpPermissionRequest) => Promise<string | null>;
  /** 우리 도구를 외부 에이전트가 부를 수 있게 내놓는다(MCP 서버). 없으면 도구 없이 돈다 */
  serveTools?: (tools: readonly BoundTool[], onExchange?: OnExchange) => Promise<{ servers: McpServer[]; close(): Promise<void> }>;
  /** 구독의 남은 양. 에이전트가 알려 줄 때만 온다 */
  onQuota?: (pools: readonly AcpQuotaPool[]) => void;
  /** 이 대화가 차지한 크기. 구독의 남은 양과는 다르다 */
  onContextSize?: (size: { used: number; size: number }) => void;
}

export interface AcpAgentReport {
  name: string | null;
  version: string | null;
  models: { id: string; label: string }[];
  efforts: { id: string; label: string }[];
  effort: string | null;
  /** null이면 이 에이전트는 남은 양을 알려 주지 않는다 */
  quota: AcpQuotaPool[] | null;
}

interface ConfigOption {
  id: string;
  category?: string | null;
  currentValue?: unknown;
  options?: unknown;
}

const isModelOption = (option: ConfigOption) => option.category === 'model' || option.id === 'model';
const isThoughtOption = (option: ConfigOption) => option.category === 'thought_level' || ['thought_level', 'reasoning_effort', 'thinking'].includes(option.id);
/** 묶음으로 나뉜 것도 한 줄로 편다 */
function choicesOf({ options }: ConfigOption): { id: string; label: string }[] {
  if (!Array.isArray(options)) return [];
  return (options as { value?: string; name?: string; options?: unknown }[]).flatMap((each) =>
    typeof each.value === 'string' ? [{ id: each.value, label: each.name ?? each.value }] : choicesOf({ id: '', options: each.options }),
  );
}

interface LegacyModelList {
  availableModels?: { modelId?: string; id?: string; name?: string; label?: string }[];
  currentModelId?: string | null;
}
function legacyModelsOf(session: object): { models: { id: string; label: string }[]; currentModelId: string | null } {
  const raw = (session as { models?: LegacyModelList | null }).models;
  const list = Array.isArray(raw?.availableModels)
    ? raw.availableModels.flatMap((each) => {
        const id = each.modelId ?? each.id;
        return typeof id === 'string' ? [{ id, label: each.name ?? each.label ?? id }] : [];
      })
    : [];
  return { models: list, currentModelId: typeof raw?.currentModelId === 'string' ? raw.currentModelId : null };
}

/** 일을 맡기지 않고 이어지는지, 무슨 모델이 있는지, 얼마나 남았는지만 본다 */
export async function inspectAcpAgent(options: AcpConnectionOptions, signal?: AbortSignal): Promise<AcpAgentReport> {
  const { agent, greeting, close } = await open(createAcpClientApp(), options, { signal });
  try {
    const session = await agent.request(methods.agent.session.new, { cwd: options.cwd ?? '/', mcpServers: [] });
    const configs = (session.configOptions ?? []) as ConfigOption[];
    const model = configs.find(isModelOption);
    const thought = configs.find(isThoughtOption);
    const models = model ? choicesOf(model) : legacyModelsOf(session).models;
    return {
      name: greeting.agentInfo?.name ?? null,
      version: greeting.agentInfo?.version ?? null,
      models,
      efforts: thought ? choicesOf(thought) : [],
      effort: typeof thought?.currentValue === 'string' ? thought.currentValue : null,
      quota: await readQuota(agent, greeting.agentCapabilities),
    };
  } finally {
    close();
  }
}

/** 이 규약에는 지시문과 앞 대화를 따로 넘기는 칸이 없다. 한 글로 묶는다 */
function composePrompt(prompt: string, instruction: string | undefined, history: readonly HistoryTurn[]): string {
  const parts = [
    ...(instruction ? [`<instructions>\n${instruction}\n</instructions>`] : []),
    ...(history.length > 0 ? [`<conversation>\n${history.map(({ role, text }) => `[${role}] ${text}`).join('\n\n')}\n</conversation>`] : []),
  ];
  return parts.length === 0 ? prompt : [...parts, prompt].join('\n\n');
}

/**
 * `@agentclientprotocol/sdk` 기반 ACP 클라이언트 Provider.
 * Antigravity, Claude Code, Codex, Gemini CLI 등 ACP 호환 외부 에이전트를
 * agent-runtime의 표준 AgentProvider 인터페이스로 연결한다.
 */
export function createAcpProvider(options: AcpProviderOptions): AgentProvider {
  return {
    id: options.id ?? 'acp',
    async *run({ prompt, instruction, history = [], tools, signal, model, reasoningEffort, requestInteraction, shouldStop, takeAdditions, onExchange }) {
      const queue: ProviderEvent[] = [];
      let wake: (() => void) | null = null;
      let finished = false;
      let runError: unknown = null;
      const rouse = () => {
        const w = wake;
        wake = null;
        w?.();
      };
      const push = (event: ProviderEvent) => {
        queue.push(event);
        rouse();
      };

      // 이번 부탁에서 이미 알린 양. 더한 값이 오므로 늘어난 만큼만 알린다
      let told: TokenUsage | null = null;
      const report = (total: TokenUsage | null, wholeTurn = false) => {
        if (!total) return;
        const step = usageSince(told, total);
        if (step.input + step.output + (step.reasoning ?? 0) === 0) return;
        told = total;
        push({ type: 'usage', model: model ?? 'acp', usage: step, ...(wholeTurn && { wholeTurn }) });
      };

      const names = new Map<string, string>();
      const app = createAcpClientApp()
        .onNotification(methods.client.session.update, ({ params }: { params: SessionNotification }) => {
          const update = params.update;
          if (update.sessionUpdate === 'agent_message_chunk' && update.content.type === 'text') {
            push({ type: 'text', delta: update.content.text });
          } else if (update.sessionUpdate === 'agent_thought_chunk' && update.content.type === 'text') {
            push({ type: 'thought', delta: update.content.text });
          } else if (update.sessionUpdate === 'usage_update') {
            options.onContextSize?.({ used: update.used, size: update.size });
            // 부탁의 처음부터 더한 값을 단계마다 주는 에이전트도 있다
            report(usageOf(update));
          } else if (update.sessionUpdate === 'tool_call') {
            names.set(update.toolCallId, update.title);
            push({ type: 'tool_call', callId: update.toolCallId, name: update.title, input: update.rawInput ?? {} });
          } else if (update.sessionUpdate === 'tool_call_update' && (update.status === 'completed' || update.status === 'failed')) {
            push({
              type: 'tool_result',
              callId: update.toolCallId,
              name: names.get(update.toolCallId) ?? update.title ?? update.toolCallId,
              result: update.status === 'completed' ? { ok: true, output: update.rawOutput ?? null } : { ok: false, error: String(update.rawOutput ?? '도구 실패') },
            });
          }
        })
        .onRequest(methods.client.session.requestPermission, async ({ params }) => {
          const choices = params.options.map((o) => ({ optionId: o.optionId, name: o.name, kind: o.kind }));
          let chosenId: string | null = null;
          if (options.onPermission) {
            chosenId = await options.onPermission({ title: params.toolCall.title ?? undefined, input: params.toolCall.rawInput, options: choices });
          } else if (requestInteraction) {
            const answer = (await requestInteraction('approval', {
              toolName: params.toolCall.title ?? params.toolCall.toolCallId,
              summary: 'ACP 에이전트가 권한 승인을 요청했습니다',
              input: params.toolCall.rawInput ?? {},
            })) as { decision?: string } | undefined;
            if (answer?.decision && answer.decision !== 'deny') {
              chosenId = choices.find((o) => o.kind === 'allow_once' || o.kind === 'allow_always')?.optionId ?? null;
            }
          }
          chosenId ??= choices.find((o) => o.kind === 'reject_once')?.optionId ?? null;
          return { outcome: chosenId === null ? { outcome: 'cancelled' } : { outcome: 'selected', optionId: chosenId } };
        });

      const work = async () => {
        const served = tools.length > 0 ? await options.serveTools?.(tools, onExchange) : undefined;
        try {
          const { agent, greeting, close } = await open(app, options, { signal, onExchange });
          try {
            if (served && served.servers.some((server) => 'type' in server && server.type === 'http') && !greeting.agentCapabilities?.mcpCapabilities?.http) throw new Error('이 에이전트는 앱의 도구를 쓰는 방식(HTTP MCP)을 지원하지 않습니다');
            const session = await timerOf(options)('session', () => agent.request(methods.agent.session.new, { cwd: options.cwd ?? '/', mcpServers: served?.servers ?? [] }));
            const { sessionId, configOptions } = session;
            let activeConfigs = (configOptions ?? []) as ConfigOption[];
            const modelOption = activeConfigs.find(isModelOption);
            const legacy = legacyModelsOf(session);
            if (model && modelOption && modelOption.currentValue !== model) {
              const updated = await agent.request(methods.agent.session.setConfigOption, { sessionId, configId: modelOption.id, value: model });
              if (Array.isArray(updated?.configOptions)) activeConfigs = updated.configOptions as ConfigOption[];
            } else if (model && !modelOption && legacy.models.some((each) => each.id === model) && legacy.currentModelId !== model) {
              await agent.request('session/set_model', { sessionId, modelId: model }).catch(() => undefined);
            }
            const thoughtOption = activeConfigs.find(isThoughtOption);
            if (reasoningEffort && thoughtOption && thoughtOption.currentValue !== reasoningEffort) {
              await agent.request(methods.agent.session.setConfigOption, { sessionId, configId: thoughtOption.id, value: reasoningEffort });
            }

            // 도는 중에는 말을 더할 수 없는 규약이다. 하던 답을 마치면 이어서 전한다
            for (let text: string | null = composePrompt(prompt, instruction, history); text !== null; ) {
              told = null;
              const reply = await agent.request(methods.agent.session.prompt, { sessionId, prompt: [{ type: 'text', text }] });
              // 단계마다 알려 주었으면 남은 만큼만, 아니면 합계를 한 번에
              report(usageOf(reply), told === null);
              if (reply.stopReason === 'refusal') throw new Error('에이전트가 이 부탁을 하지 않겠다고 했습니다');
              const added = shouldStop?.() ? [] : (takeAdditions?.() ?? []);
              text = added.length > 0 ? added.map((each) => each.text).join('\n\n') : null;
            }
            if (options.onQuota) {
              const pools = await readQuota(agent, greeting.agentCapabilities);
              if (pools) options.onQuota(pools);
            }
          } finally {
            close();
          }
        } finally {
          await served?.close();
        }
      };
      const working = work()
        .catch((error: unknown) => void (runError = error ?? new Error('알 수 없는 실패')))
        .finally(() => {
          finished = true;
          rouse();
        });

      while (!finished || queue.length > 0) {
        const event = queue.shift();
        if (event) yield event;
        else await new Promise<void>((resolve) => (wake = resolve));
      }
      await working;
      // 번호로 온 것을 runtime이 아는 말로 바꾼다
      if (isAuthRequired(runError)) throw Object.assign(new Error('AI 계정에 로그인해야 합니다', { cause: runError }), { code: 'auth_failed' });
      if (runError !== null) throw runError;
    },
  };
}

interface AcpUsage {
  inputTokens?: number | null;
  outputTokens?: number | null;
  cachedReadTokens?: number | null;
  cachedWriteTokens?: number | null;
  thoughtTokens?: number | null;
  totalTokens?: number | null;
}
/** 그 뒤로 늘어난 양 */
function usageSince(before: TokenUsage | null, total: TokenUsage): TokenUsage {
  const grown = (key: 'input' | 'output' | 'cached' | 'reasoning') => Math.max(0, (total[key] ?? 0) - (before?.[key] ?? 0));
  return { input: grown('input'), output: grown('output'), cached: grown('cached'), reasoning: grown('reasoning') };
}
/** 이번 부탁에 쓴 양. 규약의 자리는 답의 usage이고, 아직 _meta로 주는 에이전트도 있다 */
function usageOf(reply: object) {
  const { usage: own, _meta: meta } = reply as { usage?: unknown; _meta?: Record<string, unknown> | null };
  const antigravity = meta?.['antigravity'] as { turnUsage?: unknown } | undefined;
  const usage = (own ?? meta?.['usage'] ?? antigravity?.turnUsage ?? null) as AcpUsage | null;
  if (!usage || (typeof usage.inputTokens !== 'number' && typeof usage.outputTokens !== 'number')) return null;
  const [input, output, cached] = [usage.inputTokens ?? 0, usage.outputTokens ?? 0, usage.cachedReadTokens ?? 0];
  const allCached = cached + (usage.cachedWriteTokens ?? 0);
  // 우리의 input에는 캐시에서 읽은 것도 든다. 캐시를 따로 세는 에이전트는 합계로 알아본다
  const isCacheApart = allCached > 0 && usage.totalTokens === input + output + allCached;
  // 생각은 받은 양에 들어 있다. 우리는 나누어 센다
  const reasoning = usage.thoughtTokens ?? 0;
  return { input: isCacheApart ? input + allCached : input, output: Math.max(0, output - reasoning), cached, reasoning };
}

/**
 * 테스트 및 Storybook용 인프로세스 ACP 에이전트 생성기.
 * 실제 `@agentclientprotocol/sdk` 프로토콜 메시지(initialize · session/new · session/prompt · session/update)로 동작한다.
 */
export function createMockAcpAgent(options: {
  name?: string;
  thought?: string;
  chunks: readonly string[];
  delayMs?: number;
  requestPermission?: boolean;
}): AgentApp {
  return createAcpAgentApp()
    .onRequest(methods.agent.initialize, () => ({
      protocolVersion: PROTOCOL_VERSION,
      agentInfo: { name: options.name ?? 'mock-acp-agent', version: '1.0.0' },
      agentCapabilities: {},
    }))
    .onRequest(methods.agent.session.new, () => ({
      sessionId: `acp-session-${Math.random().toString(36).slice(2, 8)}`,
    }))
    .onRequest(methods.agent.session.prompt, async ({ params, client }) => {
      if (options.thought) {
        await client.notify(methods.client.session.update, {
          sessionId: params.sessionId,
          update: { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: options.thought } },
        });
      }
      if (options.requestPermission) {
        const perm = await client.request(methods.client.session.requestPermission, {
          sessionId: params.sessionId,
          toolCall: { toolCallId: 'acp-tool-1', title: 'workspace.edit', status: 'pending' },
          options: [
            { optionId: 'allow', name: '이번 한 번 허용', kind: 'allow_once' },
            { optionId: 'reject', name: '거절', kind: 'reject_once' },
          ],
        });
        if (perm.outcome.outcome === 'cancelled' || (perm.outcome.outcome === 'selected' && perm.outcome.optionId === 'reject')) {
          return { stopReason: 'refusal' };
        }
      }
      for (const chunk of options.chunks) {
        if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
        await client.notify(methods.client.session.update, {
          sessionId: params.sessionId,
          update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: chunk } },
        });
      }
      return {
        stopReason: 'end_turn',
        _meta: { usage: { inputTokens: 280, outputTokens: 140 } },
      };
    });
}
