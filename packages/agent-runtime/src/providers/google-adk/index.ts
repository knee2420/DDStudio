import type { BaseLlm, BaseSessionService, FunctionTool, InMemorySessionService } from '@google/adk';
import type { AgentProvider, BoundTool, ToolResult } from '../../contract/types';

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
  /** 추론(thought) 텍스트를 thought 이벤트로 방출할지 여부 (기본: false) */
  emitThoughts?: boolean;
  id?: string;
}

const APP_NAME = 'ddstudio';
const USER_ID = 'local';

export function createGoogleAdkProvider(options: GoogleAdkOptions): AgentProvider {
  let sessions: BaseSessionService | InMemorySessionService | undefined = options.sessionService;

  return {
    id: options.id ?? 'google-adk',
    async *run({ sessionId, prompt, tools, signal, model: modelOverride, instruction: instructionOverride, maxModelCalls }) {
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

      const toAdkTool = (tool: BoundTool): FunctionTool =>
        new adk.FunctionTool({
          name: tool.name,
          description: tool.description,
          parameters: tool.input,
          execute: (input: unknown) => tool.call(input),
        }) as unknown as FunctionTool;

      const runner = new adk.Runner({
        appName: APP_NAME,
        sessionService: sessions,
        autoCreateSession: true,
        agent: new adk.LlmAgent({
          name: 'assistant',
          model: effectiveModel,
          instruction: instructionOverride ?? options.instruction ?? '',
          tools: tools.map(toAdkTool),
        }),
      });

      // 스트리밍이면 조각(partial) 뒤에 합친 글이 한 번 더 온다. 이미 보낸 글은 다시 보내지 않는다
      let streamed = false;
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
          if (thought) yield { type: 'thought', delta: thought };
        }
        const text = parts.map((part) => (part.thought ? '' : (part.text ?? ''))).join('');
        if (text && (event.partial || !streamed)) yield { type: 'text', delta: text };
        if (event.partial) {
          streamed ||= text !== '';
          continue;
        }
        streamed = false;
        if (event.usageMetadata) {
          yield {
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
        for (const call of adk.getFunctionCalls(event)) {
          yield { type: 'tool_call', callId: call.id ?? call.name!, name: call.name!, input: call.args ?? {} };
        }
        for (const response of adk.getFunctionResponses(event)) {
          yield { type: 'tool_result', callId: response.id ?? response.name!, name: response.name!, result: toResult(response.response) };
        }
      }
    },
  };
}

/** 우리 도구는 ToolResult를 돌려준다. ADK가 스스로 거절한 경우만 다른 모양이다. */
function toResult(response: Record<string, unknown> | undefined): ToolResult {
  if (response && typeof response['ok'] === 'boolean') return response as unknown as ToolResult;
  return { ok: false, error: String(response?.['error'] ?? '도구가 결과를 돌려주지 않았습니다') };
}
