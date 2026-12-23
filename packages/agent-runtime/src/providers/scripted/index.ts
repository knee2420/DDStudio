import type { AgentProvider } from '../../contract/types';

export type ScriptStep =
  | { text: string[]; delayMs?: number }
  | { call: { name: string; input: Record<string, unknown> } }
  | { fail: string };

/** 네트워크 없이 정해진 대로 답한다. 시험과 스토리북에서 쓴다. */
export function createScriptedProvider(script: readonly ScriptStep[], id = 'scripted'): AgentProvider {
  return {
    id,
    async *run({ tools, signal }) {
      let calls = 0;
      for (const step of script) {
        if ('fail' in step) throw new Error(step.fail);
        if ('text' in step) {
          for (const delta of step.text) {
            if (step.delayMs) await new Promise((resolve) => setTimeout(resolve, step.delayMs));
            if (signal.aborted) return;
            yield { type: 'text', delta };
          }
          continue;
        }
        const { name, input } = step.call;
        const callId = `call-${(calls += 1)}`;
        yield { type: 'tool_call', callId, name, input };
        const tool = tools.find((t) => t.name === name);
        const result = tool ? await tool.call(input) : { ok: false as const, error: `없는 도구: ${name}` };
        yield { type: 'tool_result', callId, name, result };
      }
    },
  };
}
