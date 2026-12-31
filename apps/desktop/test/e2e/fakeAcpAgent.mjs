import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

// `agy usage --json`의 모양. 부를 때마다 5%씩 준다
if (process.argv[2] === 'usage') {
  const count = join(import.meta.dirname, 'usage-count');
  const asked = existsSync(count) ? Number(readFileSync(count, 'utf8')) : 0;
  writeFileSync(count, String(asked + 1));
  const buckets = [{ id: 'gemini-weekly', name: 'Weekly Limit Remaining', window: 'weekly', remaining_fraction: 0.75 - asked * 0.05, reset_time: '2030-12-31T02:20:02Z' }, { id: 'gemini-5h', name: 'Five Hour Limit Remaining', window: '5h', remaining_fraction: 0.96 }];
  console.log(JSON.stringify({ status: 'SUCCESS', command: { name: 'usage', data: { groups: [{ name: 'Gemini Models', buckets }, { name: 'Claude and GPT models', buckets: [{ id: '3p-weekly', name: 'Weekly Limit Remaining', window: 'weekly', remaining_fraction: 1 }] }] } } }));
  process.exit(0);
}
// `agy`는 대화 규약으로는 남은 양을 주지 않는다
const givesQuota = !process.argv.includes('--no-quota');

// ACP로 말하는 가짜 에이전트. 한 줄에 메시지 하나. 앱의 도구를 부르고, 자기 도구를 써도 되는지 묻는다
const waiting = new Map();
let nextId = 0;
let toolServer = null;
const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
const ask = (method, params) => new Promise((resolve) => (waiting.set((nextId += 1), resolve), send({ id: nextId, method, params })));
const update = (body) => send({ method: 'session/update', params: { sessionId: 's', update: body } });
const say = (text) => update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } });

async function callTool(method, params) {
  const headers = Object.fromEntries([['content-type', 'application/json'], ...toolServer.headers.map(({ name, value }) => [name, value])]);
  const response = await fetch(toolServer.url, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  return (await response.json()).result;
}

let effort = 'medium';
const answers = {
  initialize: () => ({ protocolVersion: 1, agentInfo: { name: '가짜 구독', version: '1.2' }, agentCapabilities: { ...(givesQuota && { quota: {} }), mcpCapabilities: { http: true } } }),
  'session/new': ({ mcpServers }) => ((toolServer = mcpServers[0] ?? null), {
    sessionId: 's',
    configOptions: [{
      id: 'thought_level',
      name: '추론 강도',
      category: 'thought_level',
      type: 'select',
      currentValue: effort,
      options: [{ value: 'low', name: 'Low' }, { value: 'medium', name: 'Medium' }, { value: 'high', name: 'High' }],
    }],
  }),
  'session/set_config_option': ({ configId, value }) => {
    if (configId === 'thought_level' && typeof value === 'string') effort = value;
    return { configOptions: [] };
  },
  'quota/status': () => ({ pools: [{ poolId: 'plan', label: '구독', meters: [{ meterId: '5h', label: '5시간', usedPercent: 40 }] }] }),
  async 'session/prompt'() {
    const { tools } = await callTool('tools/list', {});
    // Antigravity가 보내는 모양 그대로다. 우리 도구이므로 앱이 사람에게 묻지 않고 허락해야 한다
    const ToolName = tools.find((tool) => tool.name === 'document_read').name;
    const toolCall = { toolCallId: '1', title: `MCP Tool ${ToolName}`, status: 'pending', kind: 'execute', rawInput: { Arguments: { uri: '보고.md' }, ServerName: 'ddstudio', ToolName } };
    update({ sessionUpdate: 'tool_call', ...toolCall });
    const allowed = await ask('session/request_permission', { sessionId: 's', toolCall, options: [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }, { optionId: 'deny', name: 'Deny', kind: 'reject_once' }] });
    if (allowed.outcome.optionId !== 'allow') return { stopReason: 'refusal' };
    const read = await callTool('tools/call', { name: 'document_read', arguments: { uri: '보고.md' } });
    say(read.content[0].text.includes('매출은') ? '문서를 읽었습니다. ' : '못 읽었습니다. ');
    const options = [{ optionId: 'yes', name: '예', kind: 'allow_once' }, { optionId: 'no', name: '아니오', kind: 'reject_once' }];
    const { outcome } = await ask('session/request_permission', { sessionId: 's', toolCall: { toolCallId: '2', title: '터미널' }, options });
    update({ sessionUpdate: 'usage_update', used: 1200, size: 200000 });
    say(`터미널: ${outcome.optionId}`);
    return { stopReason: 'end_turn', usage: { inputTokens: 70, outputTokens: 7, cachedReadTokens: 30, cachedWriteTokens: 0, thoughtTokens: 2, totalTokens: 107 } };
  },
};

createInterface({ input: process.stdin }).on('line', async (line) => {
  const { id, method, params, result } = JSON.parse(line);
  if (method === undefined) return waiting.get(id)?.(result);
  if (id === undefined) return;
  const answer = answers[method];
  send(answer ? { id, result: await answer(params ?? {}) } : { id, error: { code: -32601, message: method } });
}).on('close', () => process.exit(0));
