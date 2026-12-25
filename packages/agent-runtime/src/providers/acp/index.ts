import {
  agent as createAcpAgentApp,
  client as createAcpClientApp,
  methods,
  PROTOCOL_VERSION,
  type AgentApp,
  type SessionNotification,
  type Stream,
} from '@agentclientprotocol/sdk';
import type { AgentProvider, ProviderEvent } from '../../contract/types';

export interface AcpProviderOptions {
  id?: string;
  /** 외부 ACP 에이전트 Stream(ndJsonStream/WS/HTTP) 또는 인프로세스 AgentApp 생성기 */
  connect: () => Stream | AgentApp | Promise<Stream | AgentApp>;
  /** 작업 디렉토리 (session/new에 전달) */
  cwd?: string;
  /** 클라이언트 이름 */
  clientName?: string;
  /** 클라이언트 버전 */
  clientVersion?: string;
  /** ACP `session/request_permission` 처리기 (없으면 기본 허용 옵션 선택) */
  onPermission?: (params: { title?: string; options: readonly { optionId: string; name: string; kind: string }[] }) => Promise<string | null>;
}

/**
 * `@agentclientprotocol/sdk` 기반 ACP 클라이언트 Provider.
 * Antigravity, Claude Code, Codex, Gemini CLI 등 ACP 호환 외부 에이전트를
 * agent-runtime의 표준 AgentProvider 인터페이스로 연결한다.
 */
export function createAcpProvider(options: AcpProviderOptions): AgentProvider {
  return {
    id: options.id ?? 'acp',
    async *run({ prompt, signal, model, requestInteraction }) {
      const queue: ProviderEvent[] = [];
      let wake: (() => void) | null = null;
      let finished = false;
      let runError: unknown = null;

      const push = (event: ProviderEvent) => {
        queue.push(event);
        const w = wake;
        wake = null;
        w?.();
      };
      const done = (error?: unknown) => {
        if (error !== undefined) runError = error;
        finished = true;
        const w = wake;
        wake = null;
        w?.();
      };

      const app = createAcpClientApp()
        .onNotification(methods.client.session.update, ({ params }: { params: SessionNotification }) => {
          const update = params.update;
          if (update.sessionUpdate === 'agent_message_chunk' && update.content.type === 'text') {
            push({ type: 'text', delta: update.content.text });
          } else if (update.sessionUpdate === 'agent_thought_chunk' && update.content.type === 'text') {
            push({ type: 'thought', delta: update.content.text });
          } else if (update.sessionUpdate === 'tool_call') {
            push({ type: 'tool_call', callId: update.toolCallId, name: update.title, input: update.rawInput ?? {} });
          } else if (update.sessionUpdate === 'tool_call_update' && (update.status === 'completed' || update.status === 'failed')) {
            push({
              type: 'tool_result',
              callId: update.toolCallId,
              name: update.title ?? update.toolCallId,
              result: update.status === 'completed' ? { ok: true, output: update.rawOutput ?? null } : { ok: false, error: String(update.rawOutput ?? '도구 실패') },
            });
          }
        })
        .onRequest(methods.client.session.requestPermission, async ({ params }) => {
          let chosenId: string | null = null;
          if (options.onPermission) {
            chosenId = await options.onPermission({
              title: params.toolCall.title ?? undefined,
              options: params.options.map((o) => ({ optionId: o.optionId, name: o.name, kind: o.kind })),
            });
          } else if (requestInteraction) {
            const answer = (await requestInteraction('approval', {
              toolName: params.toolCall.title ?? params.toolCall.toolCallId,
              summary: 'ACP 에이전트가 권한 승인을 요청했습니다',
              input: params.toolCall.rawInput ?? {},
            })) as { decision?: string } | undefined;
            if (answer?.decision && answer.decision !== 'deny') {
              chosenId = params.options.find((o) => o.kind === 'allow_once' || o.kind === 'allow_always')?.optionId ?? params.options[0]?.optionId ?? null;
            }
          } else {
            chosenId = params.options.find((o) => o.kind === 'allow_once')?.optionId ?? params.options[0]?.optionId ?? null;
          }

          if (!chosenId) return { outcome: { outcome: 'cancelled' } };
          return { outcome: { outcome: 'selected', optionId: chosenId } };
        });

      const target = await options.connect();
      const connection = 'writable' in target ? app.connect(target) : app.connect(target);
      let activeSessionId: string | undefined;

      const onAbort = () => {
        if (activeSessionId) {
          void connection.agent.notify(methods.agent.session.cancel, { sessionId: activeSessionId }).catch(() => undefined);
        }
        connection.close();
      };
      signal.addEventListener('abort', onAbort, { once: true });

      const runner = (async () => {
        try {
          await connection.agent.request(methods.agent.initialize, {
            protocolVersion: PROTOCOL_VERSION,
            clientInfo: { name: options.clientName ?? 'ddstudio', version: options.clientVersion ?? '0.1.0' },
            clientCapabilities: {},
          });

          const created = await connection.agent.request(methods.agent.session.new, {
            cwd: options.cwd ?? '/',
            mcpServers: [],
          });
          activeSessionId = created.sessionId;

          const promptResult = await connection.agent.request(methods.agent.session.prompt, {
            sessionId: created.sessionId,
            prompt: [{ type: 'text', text: prompt }],
          });

          const metaUsage = (promptResult._meta?.['usage'] ?? null) as { inputTokens?: number; outputTokens?: number; cachedReadTokens?: number; thoughtTokens?: number } | null;
          if (metaUsage && (metaUsage.inputTokens !== undefined || metaUsage.outputTokens !== undefined)) {
            push({
              type: 'usage',
              model: model ?? 'acp',
              usage: {
                input: metaUsage.inputTokens ?? 0,
                output: metaUsage.outputTokens ?? 0,
                cached: metaUsage.cachedReadTokens,
                reasoning: metaUsage.thoughtTokens,
              },
            });
          }
          done();
        } catch (error) {
          done(error);
        } finally {
          signal.removeEventListener('abort', onAbort);
          connection.close();
        }
      })();

      try {
        while (!finished || queue.length > 0) {
          if (queue.length > 0) {
            yield queue.shift()!;
            continue;
          }
          await new Promise<void>((resolve) => {
            wake = resolve;
          });
        }
        await runner;
        if (runError !== null) throw runError;
      } finally {
        signal.removeEventListener('abort', onAbort);
        connection.close();
      }
    },
  };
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
