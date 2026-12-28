import type { ScriptStep } from '../src/providers/scripted/index';

export interface ScriptedApiRequest {
  model: string;
  messages: { role: string; content: string | null; tool_calls?: unknown[] }[];
  tools?: { function: { name: string; description: string; parameters: unknown } }[];
}

/** 정해진 대로 답하는 OpenAI 방식 서버. 조금씩 보내는 것까지 진짜와 같다 */
export function createScriptedApi(script: readonly ScriptStep[], seen: ScriptedApiRequest[] = []): typeof fetch {
  return async (_, init) => {
    const request = JSON.parse(String(init?.body)) as ScriptedApiRequest;
    seen.push(structuredClone(request));
    const lastPrompt = request.messages.findLastIndex((message) => message.role === 'user');
    let skip = request.messages.slice(lastPrompt + 1).filter((message) => message.role === 'tool').length;
    // 도구를 마친 뒤에 사람이 말을 더했으면 그 앞의 도구까지 센다
    if (skip === 0) skip = request.messages.filter((message) => message.role === 'tool').length;
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (value: unknown) => controller.enqueue(encoder.encode(`data: ${typeof value === 'string' ? value : JSON.stringify(value)}\n\n`));
        try {
          for (const step of script) {
            if (skip > 0) {
              if ('call' in step) skip -= 1;
              continue;
            }
            if ('fail' in step) throw new Error(step.fail);
            if ('thought' in step) for (const text of step.thought) send({ choices: [{ delta: { reasoning_content: text } }] });
            if ('usage' in step) send({ choices: [], usage: { prompt_tokens: step.usage.input, completion_tokens: step.usage.output } });
            if ('call' in step) {
              // 받는 값은 여러 조각으로 나뉘어 온다
              const given = JSON.stringify(step.call.input);
              send({ choices: [{ delta: { tool_calls: [{ index: 0, id: `call-${request.messages.length}`, function: { name: step.call.name, arguments: '' } }] } }] });
              for (const part of [given.slice(0, 5), given.slice(5)]) send({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: part } }] } }] });
              break;
            }
            if (!('text' in step)) continue;
            for (const text of step.text) {
              if (step.delayMs) await new Promise((resolve) => setTimeout(resolve, step.delayMs));
              if (init?.signal?.aborted) return controller.error(new DOMException('취소', 'AbortError'));
              send({ choices: [{ delta: { content: text } }] });
            }
          }
          send('[DONE]');
          controller.close();
        } catch (error) {
          send({ error: { message: (error as Error).message } });
          controller.close();
        }
      },
    });
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
  };
}
