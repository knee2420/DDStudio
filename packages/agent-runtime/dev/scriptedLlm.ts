import { BaseLlm, type BaseLlmConnection, type LlmRequest, type LlmResponse } from '@google/adk';
import type { ScriptStep } from '../src/providers/scripted/index';

/** 정해진 대로 답하는 ADK 모델. 진짜 ADK 실행 흐름을 네트워크 없이 확인한다. */
export class ScriptedLlm extends BaseLlm {
  readonly #script: readonly ScriptStep[];

  constructor(script: readonly ScriptStep[]) {
    super({ model: 'scripted' });
    this.#script = script;
  }

  async *generateContentAsync(request: LlmRequest, _stream?: boolean, signal?: AbortSignal): AsyncGenerator<LlmResponse, void> {
    // 이번 질문 뒤에 끝난 도구 호출 수로 어디까지 왔는지 안다
    const contents = request.contents;
    const lastPrompt = contents.findLastIndex((c) => c.role === 'user' && c.parts?.some((p) => p.text));
    let skip = contents.slice(lastPrompt + 1).filter((c) => c.parts?.some((p) => p.functionResponse)).length;
    let said = '';
    for (const step of this.#script) {
      if (skip > 0) {
        if ('call' in step) skip -= 1;
        continue;
      }
      if ('fail' in step) throw new Error(step.fail);
      if ('call' in step) {
        const functionCall = { name: step.call.name, args: step.call.input };
        yield { partial: false, content: { role: 'model', parts: [...(said ? [{ text: said }] : []), { functionCall }] } };
        return;
      }
      if (!('text' in step)) continue;
      for (const text of step.text) {
        if (step.delayMs) await new Promise((resolve) => setTimeout(resolve, step.delayMs));
        if (signal?.aborted) return;
        said += text;
        yield { partial: true, content: { role: 'model', parts: [{ text }] } };
      }
    }
    yield { partial: false, turnComplete: true, content: { role: 'model', parts: [{ text: said }] } };
  }

  connect(): Promise<BaseLlmConnection> {
    throw new Error('실시간 연결은 쓰지 않습니다');
  }
}
