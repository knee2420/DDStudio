import type { BaseLlm, BaseSessionService, BaseTool, InMemorySessionService } from '@google/adk';
import type { HistoryTurn } from '../../contract/context';
import type { AgentProvider, ProviderEvent, BoundTool, ToolImage, ToolResult } from '../../contract/types';

export interface GoogleAdkOptions {
  /** Gemini/Gemma 모델 이름, 또는 다른 모델을 잇는 BaseLlm */
  model: string | BaseLlm;
  /** 모델 이름을 줄 때 필요하다. 저장하거나 기록하지 않는다 */
  apiKey?: string;
  /** 동적 API 키 조회기 (호출 시점 조회) */
  resolveApiKey?: () => Promise<string | undefined> | string | undefined;
  instruction?: string;
  /** 한 번 실행에서 모델을 부를 수 있는 횟수. 도구를 끝없이 부르는 것을 막는다 */
  maxModelCalls?: number;
  /** 커스텀 SessionService 주입 (없으면 InMemorySessionService) */
  sessionService?: BaseSessionService;
  /** 추론(thought)을 모델에 부탁하고 thought 이벤트로 내보낼지. 추론하지 않는 모델에 켜면 실패한다 (기본: false) */
  emitThoughts?: boolean;
  id?: string;
  /** ADK가 대화를 나누어 담는 이름. 앱의 이름을 준다 */
  appName?: string;
}

const USER_ID = 'local';
const AGENT_NAME = 'assistant';
const THINKING_LEVELS: Readonly<Record<string, string>> = {
  minimal: 'MINIMAL',
  low: 'LOW',
  medium: 'MEDIUM',
  high: 'HIGH',
  xhigh: 'HIGH',
};

const toContent = ({ role, text }: HistoryTurn) => ({ role: role === 'user' ? 'user' : 'model', parts: [{ text }] });

export function createGoogleAdkProvider(options: GoogleAdkOptions): AgentProvider {
  let sessions: BaseSessionService | InMemorySessionService | undefined = options.sessionService;

  return {
    id: options.id ?? 'google-adk',
    async *run({ sessionId, prompt, history, tools, signal, model: modelOverride, reasoningEffort, instruction: instructionOverride, maxModelCalls, takeAdditions, onExchange }) {
      // 불러오는 데 몇 초가 걸려 처음 실행할 때만 가져온다
      const adk = await import('@google/adk');
      sessions ??= new adk.InMemorySessionService();
      const apiKey = options.resolveApiKey ? await options.resolveApiKey() : options.apiKey;
      const effectiveModel =
        modelOverride && typeof options.model === 'string'
          ? new adk.Gemini({ model: modelOverride, apiKey })
          : typeof options.model === 'string'
            ? new adk.Gemini({ model: options.model, apiKey })
            : options.model;

      // 도구의 답에는 글만 실린다. 그림은 다음에 모델을 부를 때 이어서 보인다
      const shown: { name: string; images: readonly ToolImage[] }[] = [];
      const callTool = async (tool: BoundTool, input: unknown): Promise<ToolResult> => {
        const result = await tool.call(input);
        if (!result.ok || !result.images) return result;
        shown.push({ name: tool.name, images: result.images });
        return { ok: true, output: result.output };
      };

      /** JSON Schema로 적힌 도구. ADK가 스스로 바꾸면 빠지는 칸이 있어 모델에 그대로 넘긴다 */
      class DeclaredTool extends adk.BaseTool {
        constructor(private readonly tool: BoundTool) {
          super({ name: tool.name, description: tool.description });
        }
        override _getDeclaration() {
          return { name: this.tool.name, description: this.tool.description, parametersJsonSchema: this.tool.inputSchema };
        }
        override runAsync({ args }: { args: Record<string, unknown> }) {
          return callTool(this.tool, args);
        }
      }
      const toAdkTool = (tool: BoundTool): BaseTool =>
        tool.inputSchema
          ? new DeclaredTool(tool)
          : (new adk.FunctionTool({
              name: tool.name,
              description: tool.description,
              parameters: tool.input,
              execute: (input: unknown) => callTool(tool, input),
            }) as unknown as BaseTool);

      const address = { appName: options.appName ?? 'agent-runtime', userId: USER_ID, sessionId };
      if (history) {
        if (await sessions.getSession(address)) await sessions.deleteSession(address);
        const session = await sessions.createSession(address);
        for (const turn of history) await sessions.appendEvent({ session, event: adk.createEvent({ author: turn.role === 'user' ? 'user' : AGENT_NAME, content: toContent(turn) }) });
      }

      const runner = new adk.Runner({
        appName: options.appName ?? 'agent-runtime',
        sessionService: sessions,
        autoCreateSession: true,
        agent: new adk.LlmAgent({
          name: AGENT_NAME,
          model: effectiveModel,
          instruction: instructionOverride ?? options.instruction ?? '',
          tools: tools.map(toAdkTool),
          ...(options.emitThoughts && {
            generateContentConfig: {
              thinkingConfig: {
                includeThoughts: true,
                ...(reasoningEffort && THINKING_LEVELS[reasoningEffort.toLowerCase()] && { thinkingLevel: THINKING_LEVELS[reasoningEffort.toLowerCase()] as never }),
              },
            },
          }),
          // 도구를 마치고 모델을 다시 부르기 직전. 세션에도 적어야 그다음 호출에서도 기억한다
          beforeModelCallback: async ({ context, request }) => {
            const added = [
              ...shown.splice(0).map(({ name, images }) => [{ text: `${name}가 돌려준 그림` }, ...images.map((inlineData) => ({ inlineData: { ...inlineData } }))]),
              ...(takeAdditions?.() ?? []).map(({ text }) => [{ text }]),
            ];
            for (const parts of added) {
              const content = { role: 'user', parts };
              await sessions!.appendEvent({ session: context.session, event: adk.createEvent({ author: 'user', invocationId: context.invocationId, content }) });
              request.contents.push(content);
            }
            if (onExchange) {
              const { httpOptions: _http, abortSignal: _signal, ...config } = request.config ?? {};
              onExchange({ direction: 'sent', channel: 'adk', name: 'generateContent', body: { model: request.model, config, contents: request.contents } });
            }
            return undefined;
          },
          ...(onExchange && {
            afterModelCallback: ({ response }: { response: unknown }) => {
              onExchange({ direction: 'received', channel: 'adk', name: 'generateContent', body: response });
              return undefined;
            },
          }),
        }),
      });

      // 스트리밍이면 조각(partial) 뒤에 합친 글이 한 번 더 온다. 이미 보낸 글은 다시 보내지 않는다
      let streamed = false;
      let streamedThought = false;
      // 답 하나를 생각, 글, 도구로 나눠 보내면서 쓴 양은 저마다 붙인다. 한 번 부른 것은 한 번만 알린다
      let usage: ProviderEvent | null = null;
      const takeUsage = (): ProviderEvent[] => {
        const taken = usage;
        usage = null;
        return taken ? [taken] : [];
      };
      for await (const event of runner.runAsync({
        userId: USER_ID,
        sessionId,
        newMessage: { role: 'user', parts: [{ text: prompt }] },
        runConfig: { streamingMode: adk.StreamingMode.SSE, maxLlmCalls: maxModelCalls ?? options.maxModelCalls ?? 50 },
        abortSignal: signal,
      })) {
        if (event.errorCode) throw new Error(event.errorMessage ?? event.errorCode);
        const parts = event.content?.parts ?? [];
        if (options.emitThoughts) {
          const thought = parts.map((part) => (part.thought ? (part.text ?? '') : '')).join('');
          if (thought && (event.partial || !streamedThought)) yield { type: 'thought', delta: thought };
          if (event.partial) streamedThought ||= thought !== '';
        }
        const text = parts.map((part) => (part.thought ? '' : (part.text ?? ''))).join('');
        if (text && (event.partial || !streamed)) yield { type: 'text', delta: text };
        if (event.partial) {
          streamed ||= text !== '';
          continue;
        }
        streamed = false;
        streamedThought = false;
        if (event.usageMetadata) {
          usage = {
            type: 'usage',
            model: modelOverride ?? (typeof options.model === 'string' ? options.model : undefined),
            usage: {
              input: event.usageMetadata.promptTokenCount ?? 0,
              output: event.usageMetadata.candidatesTokenCount ?? 0,
              cached: event.usageMetadata.cachedContentTokenCount ?? undefined,
              reasoning: event.usageMetadata.thoughtsTokenCount ?? undefined,
            },
          };
        }
        const calls = adk.getFunctionCalls(event);
        const responses = adk.getFunctionResponses(event);
        if (calls.length > 0 || responses.length > 0) yield* takeUsage();
        for (const call of calls) {
          yield { type: 'tool_call', callId: call.id ?? call.name!, name: call.name!, input: call.args ?? {} };
        }
        for (const response of responses) {
          yield { type: 'tool_result', callId: response.id ?? response.name!, name: response.name!, result: toResult(response.response) };
        }
      }
      yield* takeUsage();
    },
  };
}

/** 우리 도구는 ToolResult를 돌려준다. ADK가 스스로 거절한 경우만 다른 모양이다. */
function toResult(response: Record<string, unknown> | undefined): ToolResult {
  if (response && typeof response['ok'] === 'boolean') return response as unknown as ToolResult;
  return { ok: false, error: String(response?.['error'] ?? '도구가 결과를 돌려주지 않았습니다') };
}
