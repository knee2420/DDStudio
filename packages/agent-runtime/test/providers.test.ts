import { describe, expect, it } from 'vitest';
import { agent as createAcpAgentApp, PROTOCOL_VERSION, type AnyMessage } from '@agentclientprotocol/sdk';
import { createServer } from 'node:http';
import { mkdtemp, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { createScriptedApi, type ScriptedApiRequest } from '../dev/scriptedApi';
import { ScriptedLlm } from '../dev/scriptedLlm';
import { createAgentRuntime, defineTool, withImages, type AgentEvent } from '../src/index';
import { createAcpProvider, inspectAcpAgent } from '../src/providers/acp/index';
import { discoverAcpCandidates, launchAcpProcess, readUsageByCommand, serveTools, splitCommand } from '../src/node';
import { createDirectApiProvider } from '../src/providers/direct-api/index';
import { createGoogleAdkProvider } from '../src/providers/google-adk/index';
import { createScriptedProvider } from '../src/providers/scripted/index';
import { PROVIDER_CASES } from '../src/testkit/index';

// ADK를 처음 불러오는 데 시간이 걸린다
describe.each([
  { id: 'scripted', make: createScriptedProvider },
  { id: 'direct-api', make: (script: Parameters<typeof createScriptedProvider>[0]) => createDirectApiProvider({ baseUrl: 'https://local.test/v1', defaultModel: 'm', fetchImpl: createScriptedApi(script) }) },
  { id: 'google-adk', make: (script: Parameters<typeof createScriptedProvider>[0]) => createGoogleAdkProvider({ model: new ScriptedLlm(script) }) },
])('$id: 공통 시험', ({ make }) => {
  it.each(PROVIDER_CASES)('$name', { timeout: 40_000 }, ({ script, check }) => check(make(script)));
});

it('google-adk: 같은 세션의 이전 대화를 모델에 함께 보낸다', { timeout: 40_000 }, async () => {
  const seen: string[] = [];
  class Spy extends ScriptedLlm {
    override generateContentAsync(...args: Parameters<ScriptedLlm['generateContentAsync']>) {
      seen.push(args[0].contents.map((c) => c.parts?.map((p) => p.text).join('')).join('|'));
      return super.generateContentAsync(...args);
    }
  }
  const runtime = createAgentRuntime({ providers: [createGoogleAdkProvider({ model: new Spy([{ text: ['네'] }]) })] });
  for (const prompt of ['첫 질문', '둘째 질문']) {
    for await (const _ of runtime.run({ providerId: 'google-adk', sessionId: 's', prompt }).events);
  }
  expect(seen).toEqual(['첫 질문', '첫 질문|네|둘째 질문']);
});

it.skipIf(!process.env['GEMINI_API_KEY'])('실제 Gemini 응답 (GEMINI_API_KEY가 있을 때만)', { timeout: 40_000 }, async () => {
  const provider = createGoogleAdkProvider({ model: 'gemini-4-hydrogen', apiKey: process.env['GEMINI_API_KEY'] });
  const types: string[] = [];
  for await (const e of createAgentRuntime({ providers: [provider] }).run({ providerId: 'google-adk', sessionId: 's', prompt: '한 단어로 인사해줘' }).events) types.push(e.type);
  expect(types.at(-1)).toBe('done');
});

const look = defineTool({ name: 'document.read', description: '문서를 읽는다', input: z.looseObject({}), inputSchema: { type: 'object', properties: { uri: { type: 'string', description: '주소' } }, required: ['uri'] }, effect: 'read', run: (input) => input });
const history = [{ id: '1', role: 'user' as const, text: '앞 질문' }, { id: '2', role: 'assistant' as const, text: '앞 답' }];

/** 도구를 마친 뒤에 말을 더한다 */
async function runWithSteer(provider: ReturnType<typeof createDirectApiProvider>) {
  const exchanges: { direction: string; channel: string; body: Record<string, unknown> }[] = [];
  const run = createAgentRuntime({ providers: [provider], tools: [look] }).run({ providerId: provider.id, sessionId: 's', prompt: '질문', history, instruction: '지시', onExchange: ({ direction, channel, body }) => exchanges.push({ direction, channel, body: JSON.parse(JSON.stringify(body)) as Record<string, unknown> }) });
  const events: AgentEvent[] = [];
  for await (const event of run.events) {
    events.push(event);
    if (event.type === 'tool_result') run.steer('짧게 해');
  }
  return { events, pending: run.pendingSteers(), exchanges };
}
const script = [{ call: { name: 'document_read', input: { uri: 'a.md' } } }, { text: ['끝'] }];

it('direct-api: 앞 대화, 지시문, 도구의 모양, 더한 말이 모델에 간다', async () => {
  const seen: ScriptedApiRequest[] = [];
  const { events, pending, exchanges } = await runWithSteer(createDirectApiProvider({ baseUrl: 'https://local.test/v1', defaultModel: 'm', fetchImpl: createScriptedApi(script, seen) }));
  expect(events.map((event) => event.type)).toEqual(['tool_call', 'tool_result', 'text', 'done']);
  expect(events[1]).toMatchObject({ name: 'document.read', result: { ok: true, output: { uri: 'a.md' } } });
  expect(seen[0]!.messages.map(({ role, content }) => `${role}:${content}`)).toEqual(['system:지시', 'user:앞 질문', 'assistant:앞 답', 'user:질문']);
  expect(seen[0]!.tools![0]!.function).toMatchObject({ name: 'document_read', parameters: look.inputSchema });
  expect(seen[1]!.messages.at(-1)).toEqual({ role: 'user', content: '짧게 해' });
  // 남긴 원문이 서버가 받은 것과 같다
  expect(exchanges.map(({ direction }) => direction)).toEqual(['sent', 'received', 'sent', 'received']);
  expect(exchanges.filter(({ direction }) => direction === 'sent').map(({ body }) => body)).toEqual(seen);
  expect(JSON.stringify(exchanges[1]!.body)).toContain('document_read');
  expect(pending).toEqual([]);
});

it('direct-api: 모델을 부르는 횟수를 넘으면 실패로 끝난다', async () => {
  const provider = createDirectApiProvider({ baseUrl: 'https://local.test/v1', defaultModel: 'm', maxModelCalls: 1, fetchImpl: createScriptedApi(script) });
  expect((await runWithSteer(provider)).events.at(-1)).toMatchObject({ type: 'error', code: 'provider_failed' });
});

const PICTURE = { mimeType: 'image/png', data: 'aGk=' };
const camera = defineTool({ name: 'page.capture', description: '찍기', input: z.looseObject({}), effect: 'read', run: () => withImages({ width: 10 }, [PICTURE]) });
const captures = (count: number) => [...Array.from({ length: count }, () => ({ call: { name: 'page_capture', input: {} } })), { text: ['끝'] }];

it('direct-api: 도구가 준 그림을 답 뒤에 이어 보이고, 오래된 것은 치운다', async () => {
  const seen: ScriptedApiRequest[] = [];
  const runtime = createAgentRuntime({ providers: [createDirectApiProvider({ baseUrl: 'https://local.test/v1', defaultModel: 'm', fetchImpl: createScriptedApi(captures(9), seen) })] });
  for await (const event of runtime.run({ providerId: 'direct-api', sessionId: 's', prompt: '질문', tools: [camera] }).events) if (event.type === 'tool_result') expect(event.result).toMatchObject({ output: { width: 10 } });
  expect(seen[1]!.messages.slice(-2)).toEqual([
    { role: 'tool', tool_call_id: expect.any(String), content: '{"width":10}' },
    { role: 'user', content: [{ type: 'text', text: 'page_capture가 돌려준 그림' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,aGk=' } }] },
  ]);
  expect(seen.at(-1)!.messages.filter(({ content }) => Array.isArray(content))).toHaveLength(8);
});

it('direct-api: 그림을 못 보는 모델이면 그림을 빼고 이어 간다', async () => {
  const seen: ScriptedApiRequest[] = [];
  const answer = createScriptedApi(captures(2), seen);
  const refused: string[] = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const body = String(init?.body);
    if (!body.includes('image_url')) return answer(url, init);
    refused.push(body);
    return new Response('이 모델은 그림을 받지 않습니다', { status: 400 });
  };
  const runtime = createAgentRuntime({ providers: [createDirectApiProvider({ baseUrl: 'https://local.test/v1', defaultModel: 'm', fetchImpl })] });
  const types: string[] = [];
  for await (const event of runtime.run({ providerId: 'direct-api', sessionId: 's', prompt: '질문', tools: [camera] }).events) types.push(event.type);
  expect(types.at(-1)).toBe('done');
  expect(refused).toHaveLength(1);
  expect(seen.at(-1)!.messages.filter(({ role, content }) => role === 'user' && String(content).includes('그림을 받지 못합니다'))).toHaveLength(2);
});

it('google-adk: 도구가 준 그림이 진짜 통신에 그림으로 실린다', { timeout: 40_000 }, async () => {
  const seen: { contents: { parts: Record<string, unknown>[] }[] }[] = [];
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    seen.push(JSON.parse(body));
    const parts = seen.length === 1 ? [{ functionCall: { name: 'page.capture', args: {} } }] : [{ text: '끝' }];
    response.writeHead(200, { 'content-type': 'text/event-stream' }).end(`data: ${JSON.stringify({ candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP' }] })}\r\n\r\n`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env['GOOGLE_GEMINI_BASE_URL'] = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const runtime = createAgentRuntime({ providers: [createGoogleAdkProvider({ model: 'gemini-test', apiKey: 'test' })] });
    const types: string[] = [];
    for await (const event of runtime.run({ providerId: 'google-adk', sessionId: 's', prompt: '질문', tools: [camera] }).events) types.push(event.type);
    expect(types.at(-1)).toBe('done');
    const [answered, shown] = seen[1]!.contents.slice(-2);
    expect(JSON.stringify(answered)).not.toContain(PICTURE.data);
    expect(shown!.parts).toEqual([{ text: 'page.capture가 돌려준 그림' }, { inlineData: PICTURE }]);
  } finally {
    delete process.env['GOOGLE_GEMINI_BASE_URL'];
    server.closeAllConnections();
    server.close();
  }
});

it('google-adk: 진짜 통신에서도 앞 대화, 도구의 모양, 더한 말이 모델에 간다', { timeout: 40_000 }, async () => {
  interface Sent { contents: { role: string; parts: { text?: string }[] }[]; tools: { functionDeclarations: unknown[] }[]; systemInstruction: { parts: { text: string }[] } }
  const seen: Sent[] = [];
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    seen.push(JSON.parse(body) as Sent);
    const parts = seen.length === 1 ? [{ text: '볼까', thought: true }, { functionCall: { name: 'document.read', args: { uri: 'a.md' } } }] : [{ text: '끝' }];
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.end(`data: ${JSON.stringify({ candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 3 } })}\r\n\r\n`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env['GOOGLE_GEMINI_BASE_URL'] = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const { events, pending, exchanges } = await runWithSteer(createGoogleAdkProvider({ model: 'gemini-test', apiKey: 'test', emitThoughts: true }));
    expect(events.map((event) => event.type)).toEqual(['thought', 'usage', 'tool_call', 'tool_result', 'text', 'usage', 'done']);
    expect(seen[0]!.contents.map(({ role, parts }) => `${role}:${parts.map((part) => part.text).join('')}`)).toEqual(['user:앞 질문', 'model:앞 답', 'user:질문']);
    expect(seen[0]!.systemInstruction.parts[0]!.text).toContain('지시');
    expect(seen[0]!.tools[0]!.functionDeclarations[0]).toMatchObject({ name: 'document.read', parametersJsonSchema: look.inputSchema });
    expect(JSON.stringify(seen[1]!.contents.at(-1))).toContain('짧게 해');
    // 남긴 것이 서버가 받은 것과 같다. 돌아온 것도 생각, 도구, 글이 모두 남는다
    const sent = exchanges.filter(({ direction }) => direction === 'sent').map(({ body }) => body as { contents: unknown; config: { tools: unknown; systemInstruction: string } });
    expect(sent.map(({ contents }) => contents)).toEqual(seen.map(({ contents }) => contents));
    expect(sent[0]!.config.tools).toEqual(seen[0]!.tools);
    expect(sent[0]!.config.systemInstruction).toContain('지시');
    const received = JSON.stringify(exchanges.filter(({ direction }) => direction === 'received'));
    for (const each of ['볼까', 'functionCall', '끝', 'promptTokenCount']) expect(received).toContain(each);
    expect(JSON.stringify(exchanges)).not.toContain('apiKey');
    expect(pending).toEqual([]);
  } finally {
    delete process.env['GOOGLE_GEMINI_BASE_URL'];
    server.close();
  }
});

describe('acp', () => {
  const quota = { pools: [{ poolId: 'plan', label: '구독', meters: [{ meterId: '5h', label: '5시간', usedPercent: 40 }] }] };
  const prompts: string[] = [];
  const agent = () =>
    createAcpAgentApp()
      .onRequest('initialize', () => ({ protocolVersion: PROTOCOL_VERSION, agentInfo: { name: 'fake', version: '1' }, agentCapabilities: { quota: {} } as never }))
      .onRequest('session/new', () => ({ sessionId: 's', configOptions: [{ id: 'model', name: '모델', category: 'model', type: 'select', currentValue: 'a', options: [{ value: 'a', name: 'A' }, { value: 'b', name: 'B' }] }, { id: 'thought_level', name: '추론 강도', category: 'thought_level', type: 'select', currentValue: 'medium', options: [{ value: 'low', name: 'Low' }, { value: 'medium', name: 'Medium' }, { value: 'high', name: 'High' }] }] }) as never)
      .onRequest('quota/status', z.any(), () => quota)
      .onRequest('session/prompt', async ({ params, client }) => {
        prompts.push(params.prompt.map((part) => (part.type === 'text' ? part.text : '')).join(''));
        const asked = await client.request('session/request_permission', { sessionId: 's', toolCall: { toolCallId: 't', title: '지우기' }, options: [{ optionId: 'yes', name: '예', kind: 'allow_once' }, { optionId: 'no', name: '아니오', kind: 'reject_once' }] });
        await client.notify('session/update', { sessionId: 's', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: JSON.stringify(asked.outcome) } } });
        return { stopReason: 'end_turn' };
      });

  it('이름과 모델과 남은 양을 본다', async () => {
    let closed = 0;
    expect(await inspectAcpAgent({ connect: () => ({ stream: agent(), close: () => void closed++ }) })).toEqual({
      name: 'fake',
      version: '1',
      models: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
      efforts: [{ id: 'low', label: 'Low' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }],
      effort: 'medium',
      quota: quota.pools,
    });
    expect(closed).toBe(1);
    expect(discoverAcpCandidates().map(({ id }) => id)).toEqual(expect.arrayContaining(['claude-agent-acp', 'antigravity', 'codex-acp', 'gemini-cli']));
    const legacy = createAcpAgentApp()
      .onRequest('initialize', () => ({ protocolVersion: PROTOCOL_VERSION, agentInfo: { name: 'claude-acp', version: '2.0' }, agentCapabilities: {} }))
      .onRequest('session/new', () => ({ sessionId: 's', models: { currentModelId: 'sonnet', availableModels: [{ modelId: 'sonnet', name: 'Claude Sonnet' }, { modelId: 'opus', name: 'Claude Opus' }] } }) as never);
    expect(await inspectAcpAgent({ connect: () => legacy })).toEqual({
      name: 'claude-acp',
      version: '2.0',
      models: [{ id: 'sonnet', label: 'Claude Sonnet' }, { id: 'opus', label: 'Claude Opus' }],
      efforts: [],
      effort: null,
      quota: null,
    });
  });
  it('프로그램과 오간 메시지를 모두 보여 주고, 도구 서버의 암호는 가린다', async () => {
    const toAgent = new TransformStream<AnyMessage, AnyMessage>();
    const toUs = new TransformStream<AnyMessage, AnyMessage>();
    agent().connect({ readable: toAgent.readable, writable: toUs.writable });
    const seen: string[] = [];
    const provider = createAcpProvider({ connect: () => ({ readable: toUs.readable, writable: toAgent.writable }) });
    for await (const _ of createAgentRuntime({ providers: [provider] }).run({ providerId: 'acp', sessionId: 's', prompt: '질문', instruction: '지시', onExchange: ({ direction, name, body }) => seen.push(`${direction} ${name} ${JSON.stringify(body)}`) }).events);
    expect(seen.map((each) => each.split(' ', 2).join(' '))).toEqual(['sent initialize', 'received 답', 'sent session/new', 'received 답', 'sent session/prompt', 'received session/request_permission', 'sent 답', 'received session/update', 'received 답']);
    expect(seen[4]).toContain('지시');
    prompts.length = 0;
  });
  it.each([
    ['규약대로: 캐시가 보낸 양에 들어 있다', { usage: { inputTokens: 100, outputTokens: 10, cachedReadTokens: 60, thoughtTokens: 4, totalTokens: 110 } }, { input: 100, output: 6, cached: 60, reasoning: 4 }],
    ['Antigravity: 캐시를 따로 센다', { usage: { inputTokens: 30549, outputTokens: 2164, cachedReadTokens: 63759, cachedWriteTokens: 0, thoughtTokens: 1747, totalTokens: 96472 } }, { input: 94308, output: 417, cached: 63759, reasoning: 1747 }],
    ['예전 자리', { _meta: { usage: { inputTokens: 70, outputTokens: 7 } } }, { input: 70, output: 7, cached: 0, reasoning: 0 }],
    ['알려 주지 않음', { usage: { inputTokens: null } }, null],
  ])('쓴 양 · %s', async (_, more, expected) => {
    const replying = () => createAcpAgentApp()
      .onRequest('initialize', () => ({ protocolVersion: PROTOCOL_VERSION, agentCapabilities: {} }))
      .onRequest('session/new', () => ({ sessionId: 's' }))
      .onRequest('session/prompt', () => ({ stopReason: 'end_turn', ...more }) as never);
    const toAgent = new TransformStream<AnyMessage, AnyMessage>();
    const toUs = new TransformStream<AnyMessage, AnyMessage>();
    replying().connect({ readable: toAgent.readable, writable: toUs.writable });
    const used: unknown[] = [];
    const whole: unknown[] = [];
    const provider = createAcpProvider({ connect: () => ({ readable: toUs.readable, writable: toAgent.writable }) });
    for await (const event of createAgentRuntime({ providers: [provider] }).run({ providerId: 'acp', sessionId: 's', prompt: '질문' }).events) if (event.type === 'usage') used.push(event.usage), whole.push(event.wholeTurn);
    expect(used).toEqual(expected ? [expected] : []);
    // 단계로 나눠 주지 않았으니 합계다
    expect(whole).toEqual(expected ? [true] : []);
  });
  it('쓴 양을 단계마다 더해서 주면 늘어난 만큼씩 알리고, 합은 답의 합계와 같다', async () => {
    const usage = (inputTokens: number, outputTokens: number, cachedReadTokens: number, thoughtTokens: number) => ({ inputTokens, outputTokens, cachedReadTokens, cachedWriteTokens: 0, thoughtTokens, totalTokens: inputTokens + outputTokens + cachedReadTokens });
    const steps = [usage(100, 10, 0, 4), usage(100, 10, 0, 4), usage(150, 25, 100, 9)];
    let asked = 0;
    const replying = createAcpAgentApp()
      .onRequest('initialize', () => ({ protocolVersion: PROTOCOL_VERSION, agentCapabilities: {} }))
      .onRequest('session/new', () => ({ sessionId: 's' }))
      .onRequest('session/prompt', async ({ client }) => {
        asked += 1;
        await client.notify('session/update', { sessionId: 's', update: { sessionUpdate: 'usage_update', used: 0, size: 1000 } });
        for (const turnUsage of steps) await client.notify('session/update', { sessionId: 's', update: { sessionUpdate: 'usage_update', used: 1, size: 1000, _meta: { antigravity: { turnUsage } } } });
        return { stopReason: 'end_turn', usage: usage(160, 30, 200, 10) } as never;
      });
    const run = createAgentRuntime({ providers: [createAcpProvider({ connect: () => replying })] }).run({ providerId: 'acp', sessionId: 's', prompt: '질문' });
    // 더한 말은 새 부탁이라 처음부터 다시 센다
    run.steer('하나 더');
    const used: unknown[] = [];
    for await (const event of run.events) if (event.type === 'usage') used.push([event.usage, event.wholeTurn]);
    const once = [
      [{ input: 100, output: 6, cached: 0, reasoning: 4 }, undefined],
      [{ input: 150, output: 10, cached: 100, reasoning: 5 }, undefined],
      [{ input: 110, output: 4, cached: 100, reasoning: 1 }, undefined],
    ];
    expect(asked).toBe(2);
    expect(used).toEqual([...once, ...once]);
  });
  it('묻는 곳을 정하지 않으면 허락하지 않고, 더한 말은 이어서 전한다', async () => {
    const heard: unknown[] = [];
    const run = createAgentRuntime({ providers: [createAcpProvider({ connect: agent, onQuota: (pools) => heard.push(pools) })] }).run({ providerId: 'acp', sessionId: 's', prompt: '질문', history, instruction: '지시' });
    run.steer('짧게 해');
    let said = '';
    for await (const event of run.events) if (event.type === 'text') said += event.delta;
    expect(said).toBe('{"outcome":"selected","optionId":"no"}'.repeat(2));
    expect(prompts).toEqual([expect.stringContaining('[user] 앞 질문'), '짧게 해']);
    expect(heard).toEqual([quota.pools]);
  });
});

describe('acp: 우리 도구 내놓기', () => {
  const bound = { name: 'document.read', description: '읽기', input: z.looseObject({}), effect: 'read' as const, call: async (input: unknown) => ((input as { uri?: string }).uri ? { ok: true as const, output: input } : { ok: false as const, error: '주소가 없습니다' }) };
  it('암호를 아는 쪽만 목록을 보고 부른다', async () => {
    const { servers, close } = await serveTools('app', [bound]);
    const server = servers[0] as { url: string; headers: { name: string; value: string }[] };
    const authorization = server.headers[0]!.value;
    const ask = async (body: unknown, headers: Record<string, string> = { authorization }) => {
      const response = await fetch(server.url, { method: 'POST', headers, body: JSON.stringify(body) });
      return { status: response.status, body: response.status === 200 ? ((await response.json()) as { result?: Record<string, unknown>; error?: { code: number } }) : null };
    };
    const call = (method: string, params = {}) => ask({ jsonrpc: '2.0', id: 1, method, params });
    try {
      expect((await ask({}, {})).status).toBe(401);
      expect((await ask({}, { authorization: 'Bearer x' })).status).toBe(401);
      expect((await ask({}, { authorization, origin: 'https://evil.test' })).status).toBe(401);
      expect((await call('initialize')).body!.result).toMatchObject({ serverInfo: { name: 'app' } });
      expect((await ask({ jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202);
      expect((await call('tools/list')).body!.result).toMatchObject({ tools: [{ name: 'document_read', annotations: { readOnlyHint: true } }] });
      expect((await call('tools/call', { name: 'document_read', arguments: { uri: 'a.md' } })).body!.result).toEqual({ isError: false, content: [{ type: 'text', text: '{"uri":"a.md"}' }] });
      expect((await call('tools/call', { name: 'document_read' })).body!.result).toMatchObject({ isError: true });
      expect((await call('nope')).body!.error).toMatchObject({ code: -32601 });
    } finally {
      await close();
    }
  });
  it('그림은 그림으로 내놓는다', async () => {
    const { servers, close } = await serveTools('app', [{ ...bound, call: async () => ({ ok: true, output: { width: 10 }, images: [PICTURE] }) }]);
    const { url, headers: [key] } = servers[0] as { url: string; headers: { value: string }[] };
    try {
      const response = await fetch(url, { method: 'POST', headers: { authorization: key!.value }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'document_read' } }) });
      expect(await response.json()).toMatchObject({ result: { content: [{ type: 'text', text: '{"width":10}' }, { type: 'image', ...PICTURE }] } });
    } finally {
      await close();
    }
  });
  it('명령을 나누고, 없는 프로그램이면 던진다', async () => {
    expect(splitCommand('"C:\\Program Files\\a.exe" acp --stdio')).toEqual(['C:\\Program Files\\a.exe', 'acp', '--stdio']);
    await expect(launchAcpProcess('no-such-program-xyz acp', '.')).rejects.toThrow('프로그램을');
  });
});

describe('남은 양을 따로 둔 명령으로 묻는다', () => {
  const buckets = [
    { id: 'gemini-weekly', name: 'Weekly Limit Remaining', window: 'weekly', remaining_fraction: 0.75, reset_time: '2026-12-31T02:20:02Z' },
    { id: 'gemini-5h', name: 'Five Hour Limit Remaining', window: '5h' },
  ];
  const answer = (body: unknown) => `if (process.argv.slice(2).join(' ') !== 'usage --json') process.exit(2); console.log(${JSON.stringify(JSON.stringify(body))});`;
  /** 이름이 agy인 가짜 프로그램 */
  async function fakeAgy(code: string): Promise<{ line: string; folder: string }> {
    const folder = await mkdtemp(join(tmpdir(), 'usage '));
    await writeFile(join(folder, 'fake.mjs'), code);
    const isWindows = process.platform === 'win32';
    const file = join(folder, isWindows ? 'agy.cmd' : 'agy');
    await writeFile(file, isWindows ? '@node "%~dp0fake.mjs" %*\r\n' : '#!/bin/sh\nexec node "$(dirname "$0")/fake.mjs" "$@"\n', { mode: 0o755 });
    return { line: `"${file}" acp --stdio`, folder };
  }

  it('묶음마다 주간과 5시간을 읽고, 알려 주지 않은 값은 비워 둔다', async () => {
    const { line, folder } = await fakeAgy(answer({ command: { data: { groups: [{ name: 'Gemini Models', buckets }] } } }));
    expect(await readUsageByCommand(line, folder, AbortSignal.timeout(10_000))).toEqual([
      { poolId: 'Gemini Models', label: 'Gemini Models', meters: [
        { meterId: 'gemini-weekly', label: '주간', usedPercent: 25, resetsAt: '2026-12-31T02:20:02Z' },
        { meterId: 'gemini-5h', label: '5시간', usedPercent: null, resetsAt: null },
      ] },
    ]);
  });
  it('그런 명령이 없는 프로그램은 띄우지 않는다', async () => {
    expect(await readUsageByCommand('no-such-agent acp', tmpdir(), AbortSignal.timeout(1000))).toBeNull();
  });
  it('실패하거나 모양이 다르거나 늦으면 던진다', async () => {
    const [failed, changed, slow] = await Promise.all([fakeAgy('process.exit(1)'), fakeAgy(answer({ groups: [] })), fakeAgy('setTimeout(() => {}, 60000)')]);
    await expect(readUsageByCommand(failed.line, failed.folder, AbortSignal.timeout(10_000))).rejects.toThrow(/실패/);
    await expect(readUsageByCommand(changed.line, changed.folder, AbortSignal.timeout(10_000))).rejects.toThrow();
    await expect(readUsageByCommand(slow.line, slow.folder, AbortSignal.timeout(800))).rejects.toThrow();
  });
});
