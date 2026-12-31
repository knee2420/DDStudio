import { z } from 'zod';
import type { AgentProvider, BoundTool, ProviderEvent, TokenUsage, ToolImage, ToolResult } from '../../contract/types';
import type { OnExchange } from '../../contract/trace';
import { readServerEvents } from './serverEvents';

export interface DirectApiProviderOptions {
  id?: string;
  baseUrl: string;
  defaultModel: string;
  apiKey?: string;
  resolveApiKey?: () => Promise<string | undefined> | string | undefined;
  /** 한 번 실행에서 모델을 부를 수 있는 횟수. 도구를 끝없이 부르는 것을 막는다 (기본 50) */
  maxModelCalls?: number;
  /** 테스트·프록시 주입용 fetch */
  fetchImpl?: typeof fetch;
  onHeaders?: (headers: Record<string, string>) => void;
}

interface WireCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}
type WireMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'user'; content: ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[] }
  | { role: 'assistant'; content: string | null; tool_calls?: WireCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

interface WireUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number } | null;
  completion_tokens_details?: { reasoning_tokens?: number } | null;
}
interface WireDelta {
  content?: string | null;
  /** 추론 글. 서버마다 이름이 다르다 */
  reasoning_content?: string | null;
  reasoning?: string | null;
  tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[];
}
interface WireChunk {
  choices?: { delta?: WireDelta; message?: WireDelta }[];
  usage?: WireUsage | null;
  error?: { message?: string };
}

/** 부를 때마다 앞의 것을 모두 다시 보내므로 최근의 그림만 남긴다 */
const MAX_IMAGES = 8;
const NOT_SEEN = '(이 모델은 그림을 받지 못합니다. 그림을 본 것처럼 말하지 말고, 글로 받은 것만 쓰세요)';
const hasImages = ({ content }: WireMessage) => Array.isArray(content);
const toImages = (name: string, images: readonly ToolImage[]): WireMessage => ({
  role: 'user',
  content: [{ type: 'text', text: `${name}가 돌려준 그림` }, ...images.map(({ mimeType, data }) => ({ type: 'image_url' as const, image_url: { url: `data:${mimeType};base64,${data}` } }))],
});
function dropImages(messages: WireMessage[], keep: number, instead: string): void {
  let left = keep;
  for (const [index, message] of [...messages.entries()].toReversed()) {
    if (!Array.isArray(message.content)) continue;
    left -= message.content.length - 1;
    if (left < 0) messages[index] = { role: 'user', content: instead };
  }
}

/** 이 방식의 도구 이름에는 점을 쓸 수 없다 */
const toWireName = (name: string) => name.replace(/[^A-Za-z0-9_-]/g, '_');

const failure = (message: string, code?: string) => Object.assign(new Error(message), code === undefined ? {} : { code });

/**
 * BYOK (본인 무료/유료 API · 로컬 Ollama/vLLM · OpenAI-compatible 게이트웨이)용 Direct API Provider.
 * 모델이 도구를 부르면 실행해 돌려주고, 더 부를 것이 없을 때까지 되풀이한다.
 */
export function createDirectApiProvider(options: DirectApiProviderOptions): AgentProvider {
  const fetcher = options.fetchImpl ?? globalThis.fetch;

  async function ask(body: Record<string, unknown>, signal: AbortSignal, onExchange?: OnExchange): Promise<Response> {
    const apiKey = options.resolveApiKey ? await options.resolveApiKey() : options.apiKey;
    onExchange?.({ direction: 'sent', channel: 'http', name: 'chat/completions', body });
    const response = await fetcher(`${options.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify(body),
    });
    options.onHeaders?.(Object.fromEntries(response.headers.entries()));
    if (response.ok) return response;
    const detail = await response.text().catch(() => response.statusText);
    onExchange?.({ direction: 'received', channel: 'http', name: `chat/completions ${response.status}`, body: detail });
    if (response.status === 401 || response.status === 403) throw failure(`인증 실패 (${response.status}): API 키를 확인해 주세요`, 'auth_failed');
    if (response.status === 429) throw failure(`요청 한도 초과 (429): 잠시 후 다시 시도하거나 폴백 모델로 전환하세요. ${detail}`, 'rate_limited');
    throw Object.assign(failure(`Direct API 오류 (${response.status}): ${detail}`), { refused: true });
  }

  return {
    id: options.id ?? 'direct-api',
    async *run({ prompt, model, reasoningEffort, instruction, history = [], tools, signal, maxModelCalls, shouldStop, takeAdditions, onExchange }) {
      const usedModel = model ?? options.defaultModel;
      const byName = new Map(tools.map((tool) => [toWireName(tool.name), tool]));
      if (byName.size !== tools.length) throw failure('점을 빼면 이름이 같아지는 도구가 있습니다');
      const declared = [...byName].map(([name, tool]) => ({ type: 'function', function: { name, description: tool.description, parameters: tool.inputSchema ?? z.toJSONSchema(tool.input, { io: 'input', unrepresentable: 'any' }) } }));
      const messages: WireMessage[] = [
        ...(instruction ? [{ role: 'system' as const, content: instruction }] : []),
        ...history.map(({ role, text }): WireMessage => (role === 'user' ? { role, content: text } : { role: 'assistant', content: text })),
        { role: 'user', content: prompt },
      ];

      let canSee = true;
      const limit = maxModelCalls ?? options.maxModelCalls ?? 50;
      for (let round = 1; ; round += 1) {
        if (round > limit) throw failure(`모델을 ${limit}번 불러도 끝나지 않아 멈췄습니다`);
        const send = () => ask({ model: usedModel, ...(reasoningEffort && { reasoning_effort: reasoningEffort }), messages: [...messages], stream: true, stream_options: { include_usage: true }, ...(declared.length > 0 && { tools: declared }) }, signal, onExchange);
        const response = await send().catch((error: Error & { refused?: true }) => {
          // 그림을 못 보는 모델은 부탁을 통째로 거절한다. 그림을 빼고 한 번 더 묻는다
          if (!error.refused || !messages.some(hasImages)) throw error;
          canSee = false;
          dropImages(messages, 0, NOT_SEEN);
          return send();
        });
        const { text, calls } = yield* readReply(response, usedModel, onExchange);
        messages.push({ role: 'assistant', content: text === '' ? null : text, ...(calls.length > 0 && { tool_calls: calls }) });
        if (calls.length === 0) return;

        for (const call of calls) yield { type: 'tool_call', callId: call.id, name: byName.get(call.function.name)?.name ?? call.function.name, input: parseInput(call) ?? {} };
        const shown: WireMessage[] = [];
        for await (const { call, result } of runCalls(calls, byName)) {
          messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result.ok ? (result.output ?? null) : { error: result.error }) });
          // 도구의 답에는 글만 실을 수 있어, 답이 모두 끝난 뒤에 따로 보인다
          if (result.ok && result.images) shown.push(canSee ? toImages(call.function.name, result.images) : { role: 'user', content: NOT_SEEN });
          yield { type: 'tool_result', callId: call.id, name: byName.get(call.function.name)?.name ?? call.function.name, result };
        }
        messages.push(...shown);
        dropImages(messages, MAX_IMAGES, '(앞에서 본 그림은 치웠습니다. 다시 보려면 도구를 다시 부르세요)');
        if (shouldStop?.()) return;
        for (const { text: added } of takeAdditions?.() ?? []) messages.push({ role: 'user', content: added });
      }
    },
  };
}

function parseInput({ function: { arguments: given } }: WireCall): unknown {
  if (given.trim() === '') return {};
  try {
    return JSON.parse(given);
  } catch {
    return undefined;
  }
}

/** 읽기만 하는 것들은 함께 돌린다. 바꾸는 것이 섞였으면 부른 차례대로 */
async function* runCalls(calls: readonly WireCall[], byName: ReadonlyMap<string, BoundTool>): AsyncGenerator<{ call: WireCall; result: ToolResult }> {
  const run = async (call: WireCall): Promise<ToolResult> => {
    const tool = byName.get(call.function.name);
    if (!tool) return { ok: false, error: `없는 도구: ${call.function.name}` };
    const input = parseInput(call);
    return input === undefined ? { ok: false, error: '입력이 올바른 JSON이 아닙니다' } : tool.call(input);
  };
  const together = calls.every((call) => byName.get(call.function.name)?.effect === 'read');
  const running = together ? calls.map(run) : null;
  for (const [index, call] of calls.entries()) yield { call, result: await (running?.[index] ?? run(call)) };
}

/** 모델의 답 하나. 조금씩 주지 못하는 서버의 답도 받는다 */
async function* readReply(response: Response, model: string, onExchange?: OnExchange): AsyncGenerator<ProviderEvent, { text: string; calls: WireCall[] }> {
  const isStream = response.headers.get('content-type')?.includes('text/event-stream') ?? false;
  const chunks = isStream ? readServerEvents(response) : [await response.json()];
  let text = '';
  let usage: WireUsage | null = null;
  const calls = new Map<number, WireCall>();
  const raw: WireChunk[] = [];
  try {
    for await (const chunk of chunks as AsyncIterable<WireChunk> | WireChunk[]) {
      if (onExchange) raw.push(chunk);
      if (chunk.error) throw failure(chunk.error.message ?? '서버가 답을 하다 멈췄습니다');
      usage = chunk.usage ?? usage;
      const delta = chunk.choices?.[0]?.delta ?? chunk.choices?.[0]?.message;
      if (!delta) continue;
      const thought = delta.reasoning_content ?? delta.reasoning;
      if (thought) yield { type: 'thought', delta: thought };
      if (delta.content) {
        text += delta.content;
        yield { type: 'text', delta: delta.content };
      }
      for (const [at, part] of (delta.tool_calls ?? []).entries()) {
        const index = part.index ?? at;
        const call = calls.get(index) ?? { id: part.id ?? `call-${index}`, type: 'function', function: { name: '', arguments: '' } };
        if (part.id) call.id = part.id;
        call.function.name += part.function?.name ?? '';
        call.function.arguments += part.function?.arguments ?? '';
        calls.set(index, call);
      }
    }
  } finally {
    // 도중에 끊겨도 거기까지 온 것은 남긴다
    onExchange?.({ direction: 'received', channel: 'http', name: `chat/completions ${response.status}`, body: raw });
  }
  if (usage) yield { type: 'usage', model, usage: toUsage(usage) };
  return { text, calls: [...calls].sort(([a], [b]) => a - b).map(([, call]) => call) };
}

function toUsage(usage: WireUsage): TokenUsage {
  const cached = usage.prompt_tokens_details?.cached_tokens;
  const reasoning = usage.completion_tokens_details?.reasoning_tokens;
  return { input: usage.prompt_tokens ?? 0, output: usage.completion_tokens ?? 0, ...(cached !== undefined && { cached }), ...(reasoning !== undefined && { reasoning }) };
}
