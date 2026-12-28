import type { AgentProvider, TokenUsage } from '../../contract/types';

export type ScriptStep =
  | { text: string[]; delayMs?: number }
  | { thought: string[]; delayMs?: number }
  | { call: { name: string; input: Record<string, unknown> } }
  | { interaction: { kind: string; payload: unknown } }
  | { usage: TokenUsage; cost?: number; model?: string }
  | { fail: string; code?: string };

export type ScriptResolver = (context: { prompt: string; model?: string; profileId?: string; sessionId: string }) => readonly ScriptStep[];

/** 네트워크 없이 정해진 대로 답한다. 시험과 스토리북에서 쓴다. */
export function createScriptedProvider(script: readonly ScriptStep[], id = 'scripted'): AgentProvider {
  return createDynamicScriptedProvider(() => script, id);
}

/** 요청(프로파일·모델·프롬프트)에 따라 동적으로 스크립트를 반환하는 목 Provider. */
export function createDynamicScriptedProvider(resolveScript: ScriptResolver, id = 'scripted'): AgentProvider {
  return {
    id,
    async *run({ sessionId, prompt, model, profileId, tools, signal, shouldStop, takeAdditions, requestInteraction }) {
      const steps = resolveScript({ prompt, model, profileId, sessionId });
      let calls = 0;
      let ixCalls = 0;

      for (const step of steps) {
        if (signal.aborted) return;
        if ('fail' in step) {
          const err = new Error(step.fail) as Error & { code?: string };
          if (step.code) err.code = step.code;
          throw err;
        }
        if ('thought' in step) {
          for (const delta of step.thought) {
            if (step.delayMs) await new Promise((resolve) => setTimeout(resolve, step.delayMs));
            if (signal.aborted) return;
            yield { type: 'thought', delta };
          }
          continue;
        }
        if ('text' in step) {
          for (const delta of step.text) {
            if (step.delayMs) await new Promise((resolve) => setTimeout(resolve, step.delayMs));
            if (signal.aborted) return;
            yield { type: 'text', delta };
          }
          const additions = takeAdditions?.() ?? [];
          for (const add of additions) {
            yield { type: 'text', delta: `\n[실행 중 지시 반영(${add.when}): ${add.text}]` };
          }
          if (shouldStop?.()) return;
          continue;
        }
        if ('usage' in step) {
          yield { type: 'usage', usage: step.usage, cost: step.cost, model: step.model ?? model };
          if (shouldStop?.()) return;
          continue;
        }
        if ('interaction' in step) {
          const requestId = `ix-step-${++ixCalls}`;
          yield { type: 'interaction', requestId, kind: step.interaction.kind, payload: step.interaction.payload };
          const response = requestInteraction
            ? await requestInteraction(step.interaction.kind, step.interaction.payload)
            : { acknowledged: true };
          yield { type: 'interaction_result', requestId, kind: step.interaction.kind, response };
          if (shouldStop?.()) return;
          continue;
        }
        const { name, input } = step.call;
        const callId = `call-${(calls += 1)}`;
        yield { type: 'tool_call', callId, name, input };
        const tool = tools.find((t) => t.name === name);
        const result = tool ? await tool.call(input) : { ok: false as const, error: `없는 도구: ${name}` };
        yield { type: 'tool_result', callId, name, result };
        if (shouldStop?.()) return;
      }
    },
  };
}
