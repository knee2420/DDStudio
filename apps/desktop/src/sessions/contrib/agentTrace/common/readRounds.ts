import type { TraceEntry } from '../../../../platform/agentTrace/common/agentTrace';

export type Exchange = Extract<TraceEntry, { kind: 'exchange' }>;
export type TurnStart = Extract<TraceEntry, { kind: 'turn' }>;
export type ToolRun = Extract<TraceEntry, { kind: 'tool' }>;

export interface ModelCall {
  /** 보낸 쪽이 붙인 번호. 없으면 이름으로 잇는다 */
  id: string;
  name: string;
  input: unknown;
}
/** 모델에게 한 번 보내고 받은 것. 서버마다 다른 모양을 하나로 맞췄다 */
export interface Round {
  sent: Exchange;
  /** 지시문 칸. 따로 없는 쪽이면 보낸 글 전체 */
  instruction: string;
  /** 보낸 글 전체 */
  text: string;
  /** 앞에서부터 차례대로 보낸 말. 앞의 것이 그대로 남아 있는지 볼 때 쓴다 */
  messages: string[];
  /** 모델이 받은 도구 이름. 아직 받아 가지 않았으면 null */
  tools: string[] | null;
  /** 도구 설명이 차지한 글자 수 */
  toolChars: number;
  /** 이번에 함께 보낸 도구의 결과. 앞 바퀴의 것도 들어 있다 */
  results: { id: string; text: string }[];
  received: Exchange[];
  thought: string;
  answer: string;
  calls: ModelCall[];
}
export interface Turn {
  start: TurnStart;
  rounds: Round[];
  /** 규약에 딸린 것. 인사, 세션 만들기 */
  others: Exchange[];
  tools: ToolRun[];
  steers: { at: number; text: string }[];
  ended: boolean;
  error: string | null;
}

type Json = Record<string, unknown>;
const asObject = (value: unknown): Json => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : {});
const asList = (value: unknown): Json[] => (Array.isArray(value) ? value.map(asObject) : []);
const asText = (value: unknown): string => (typeof value === 'string' ? value : '');
/** 글 조각들. 문자열 하나로 오기도 하고 나뉘어 오기도 한다 */
const textOf = (content: unknown): string => (typeof content === 'string' ? content : asList(content).map(({ text }) => asText(text)).join(''));
const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text === '' ? '{}' : text);
  } catch {
    return text;
  }
};

const sizeOf = (value: unknown): number => (value === undefined ? 0 : JSON.stringify(value).length);

type Sent = Pick<Round, 'instruction' | 'text' | 'messages' | 'tools' | 'toolChars' | 'results'>;
type Received = Pick<Round, 'thought' | 'answer' | 'calls'>;

function readHttpSent(body: Json): Sent {
  const messages = asList(body['messages']);
  return {
    instruction: messages.filter(({ role }) => role === 'system').map(({ content }) => textOf(content)).join('\n\n'),
    text: messages.map(({ content }) => textOf(content)).join('\n'),
    messages: messages.map((message) => JSON.stringify(message)),
    tools: asList(body['tools']).map((tool) => asText(asObject(tool['function'])['name'])),
    toolChars: sizeOf(body['tools']),
    results: messages.filter(({ role }) => role === 'tool').map((message) => ({ id: asText(message['tool_call_id']), text: textOf(message['content']) })),
  };
}
function readHttpReceived(received: readonly Exchange[]): Received {
  const found: Received = { thought: '', answer: '', calls: [] };
  const calls = new Map<unknown, { id: string; name: string; input: string }>();
  for (const { body } of received)
    for (const chunk of asList(body)) {
      const choice = asList(chunk['choices'])[0] ?? {};
      const delta = asObject(choice['delta'] ?? choice['message']);
      found.thought += asText(delta['reasoning_content'] ?? delta['reasoning']);
      found.answer += textOf(delta['content']);
      for (const [at, part] of asList(delta['tool_calls']).entries()) {
        const key = part['index'] ?? at;
        const call = calls.get(key) ?? { id: `call-${String(key)}`, name: '', input: '' };
        const made = asObject(part['function']);
        calls.set(key, { id: asText(part['id']) || call.id, name: call.name + asText(made['name']), input: call.input + asText(made['arguments']) });
      }
    }
  found.calls = [...calls.values()].map((call) => ({ ...call, input: parsed(call.input) }));
  return found;
}

function readAdkSent(body: Json): Sent {
  const config = asObject(body['config']);
  const contents = asList(body['contents']);
  const parts = contents.flatMap((content) => asList(content['parts']));
  const { systemInstruction } = config;
  const instruction = typeof systemInstruction === 'string' ? systemInstruction : textOf(asObject(systemInstruction)['parts']);
  return {
    instruction,
    text: [instruction, ...parts.map(({ text }) => asText(text))].join('\n'),
    messages: contents.map((content) => JSON.stringify(content)),
    tools: asList(config['tools']).flatMap((tool) => asList(tool['functionDeclarations']).map(({ name }) => asText(name))),
    toolChars: sizeOf(config['tools']),
    // 번호는 ADK가 붙였다 뗐다 하므로 이름과 차례로 잇는다
    results: parts.flatMap(({ functionResponse }) => (functionResponse ? [{ id: asText(asObject(functionResponse)['name']), text: JSON.stringify(asObject(functionResponse)['response']) }] : [])),
  };
}
function readAdkReceived(received: readonly Exchange[]): Received {
  // 조각 뒤에 합친 것이 한 번 더 온다. 끊겨서 조각만 왔으면 조각을 잇는다
  const bodies = received.map(({ body }) => asObject(body));
  const whole = bodies.filter(({ partial }) => partial !== true);
  const parts = (whole.length > 0 ? whole : bodies).flatMap((body) => asList(asObject(body['content'])['parts']));
  return {
    thought: parts.filter(({ thought }) => thought === true).map(({ text }) => asText(text)).join(''),
    answer: parts.filter(({ thought }) => thought !== true).map(({ text }) => asText(text)).join(''),
    calls: parts.flatMap(({ functionCall }) => {
      if (!functionCall) return [];
      const { name, args } = asObject(functionCall);
      return [{ id: asText(name), name: asText(name), input: args ?? {} }];
    }),
  };
}

/** ACP는 부탁 하나가 한 바퀴다. 그 안에서 모델을 몇 번 부르는지는 저쪽만 안다. 도구는 mcp로 오간다 */
function readAcpSent(body: Json): Sent {
  const text = textOf(asObject(body['params'])['prompt']);
  return { instruction: text, text, messages: [], tools: null, toolChars: 0, results: [] };
}
function addAcp(round: Round, exchange: Exchange): void {
  const body = asObject(exchange.body);
  if (exchange.channel === 'acp') {
    const update = asObject(asObject(body['params'])['update']);
    const said = asText(asObject(update['content'])['text']);
    if (update['sessionUpdate'] === 'agent_message_chunk') round.answer += said;
    if (update['sessionUpdate'] === 'agent_thought_chunk') round.thought += said;
    return;
  }
  const id = String(body['id'] ?? '');
  if (exchange.name.startsWith('tools/call') && exchange.direction === 'received') {
    const params = asObject(body['params']);
    round.calls.push({ id, name: asText(params['name']), input: params['arguments'] ?? {} });
  } else if (exchange.name.startsWith('tools/call')) round.results.push({ id, text: textOf(asObject(body['result'])['content']) });
}
const listedTools = ({ channel, direction, name, body }: Exchange): string[] | null =>
  channel === 'mcp' && direction === 'sent' && name === 'tools/list' ? asList(asObject(asObject(body)['result'])['tools']).map((tool) => asText(tool['name'])) : null;

function readTurnRounds(exchanges: readonly Exchange[]): Pick<Turn, 'rounds' | 'others'> {
  const rounds: Round[] = [];
  const others: Exchange[] = [];
  let listed: Pick<Round, 'tools' | 'toolChars'> = { tools: null, toolChars: 0 };
  const open = (sent: Exchange, read: Sent) => void rounds.push({ sent, ...read, received: [], thought: '', answer: '', calls: [] });
  for (const exchange of exchanges) {
    const { channel, direction, name } = exchange;
    const last = rounds.at(-1);
    if (channel === 'http' || channel === 'adk') {
      if (direction === 'sent') open(exchange, (channel === 'http' ? readHttpSent : readAdkSent)(asObject(exchange.body)));
      else last?.received.push(exchange);
      continue;
    }
    const tools = listedTools(exchange);
    if (tools) {
      listed = { tools, toolChars: sizeOf(asObject(asObject(exchange.body)['result'])['tools']) };
      if (last) Object.assign(last, listed);
    }
    if (channel === 'acp' && direction === 'sent' && name === 'session/prompt') open(exchange, { ...readAcpSent(asObject(exchange.body)), ...listed });
    else if (last) {
      last.received.push(exchange);
      addAcp(last, exchange);
    } else others.push(exchange);
  }
  for (const round of rounds) {
    if (round.sent.channel === 'http') Object.assign(round, readHttpReceived(round.received));
    if (round.sent.channel === 'adk') Object.assign(round, readAdkReceived(round.received));
  }
  return { rounds, others };
}

/** 적힌 것을 맡긴 차례마다 묶는다. 보조가 끼어들어도 섞이지 않는다 */
export function readTurns(entries: readonly TraceEntry[]): Turn[] {
  return entries.flatMap((start) => {
    if (start.kind !== 'turn') return [];
    const own = entries.filter((entry) => 'turn' in entry && entry.turn === start.turn);
    const end = own.find((entry) => entry.kind === 'turnEnd');
    return [{
      start,
      ...readTurnRounds(own.filter((entry) => entry.kind === 'exchange')),
      tools: own.filter((entry) => entry.kind === 'tool'),
      steers: own.filter((entry) => entry.kind === 'steer').map(({ at, text }) => ({ at, text })),
      ended: end !== undefined,
      error: end?.error ?? null,
    }];
  });
}
