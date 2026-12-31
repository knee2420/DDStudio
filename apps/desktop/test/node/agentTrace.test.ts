import { createDirectApiProvider } from 'agent-runtime/providers/direct-api';
import { CommandInfo, TaskRequest, type Addition } from 'contracts';
import { describe, expect, it } from 'vitest';
import type { AgentTask } from '../../src/platform/agentHost/common/agentProvider';
import { parseTrace, toTraceLine, type TraceBody, type TraceEntry } from '../../src/platform/agentTrace/common/agentTrace';
import { checkTrace } from '../../src/sessions/contrib/agentTrace/common/checkTrace';
import { readTurns } from '../../src/sessions/contrib/agentTrace/common/readRounds';
import { createRuntimeAgentProvider } from '../../src/sessions/contrib/providers/runtime/node/runtimeProvider';

const SECRET = 'sk-not"real';
const command = (id: string, access: 'read' | 'record' | 'edit') => CommandInfo.parse({ id, title: id, description: `${id} 설명`, inputSchema: { type: 'object' }, outputSchema: {}, callers: ['agent'], say: { doing: '', done: '', failed: '' }, access, long: true });
const COMMANDS = [
  ...['document.find', 'document.read', 'document.inspectBlocks'].map((id) => command(id, 'read')),
  ...['document.applyBlocks', 'document.applyNodes'].map((id) => command(id, 'edit')),
  ...['agent.askUser', 'agent.spawn', 'agent.finish', 'evaluation.save', 'task.save', 'task.finish'].map((id) => command(id, 'record')),
];
type Reply = { text: string } | { calls: [name: string, input: unknown][] };
const BRIEF = { goal: '숫자 찾기', look: [], doneWhen: '찾으면', returns: '숫자', known: [], limits: { minutes: 5, rounds: 1, cost: null } };

/** 앱의 어댑터와 진짜 provider를 그대로 쓴다. 서버의 답만 정해 둔다 */
async function record(replies: Reply[], { execute = () => ({}), additions = [], prompt = `고쳐 줘 ${SECRET}`, extraCommands = [] }: { execute?: (name: string) => unknown; additions?: Addition[]; prompt?: string; extraCommands?: CommandInfo[] } = {}): Promise<TraceEntry[]> {
  const lines: string[] = [];
  const trace = (body: TraceBody) => void lines.push(toTraceLine(body, SECRET));
  const fetchImpl = (async () => {
    const reply = replies.shift()!;
    const message = 'text' in reply ? { content: reply.text } : { content: null, tool_calls: reply.calls.map(([name, input], index) => ({ index, id: `call_${index}`, function: { name, arguments: JSON.stringify(input) } })) };
    return Response.json({ choices: [{ message }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  }) as typeof fetch;
  const task: AgentTask = {
    request: TaskRequest.parse({ taskId: 't', conversationId: 'c', prompt, context: [], activeDocument: '글.md', openDocuments: [], snapshotIds: [], claimId: null, allowed: [], scope: { uris: [], sourceIds: [], web: 'off' }, permission: 'ask', limits: { minutes: 60, rounds: 5, cost: null }, previousReview: [], resume: false }),
    backend: { backendId: 'b', provider: 'x', model: 'm', fields: {}, secret: SECRET, price: null, workFolder: '.' },
    history: [{ role: 'user', text: '앞 질문' }, { role: 'assistant', text: '앞 "답"' }],
    signal: new AbortController().signal,
    image: async () => '',
    beginHelper: async () => undefined,
    signalOf: () => new AbortController().signal,
    commands: async () => [...COMMANDS, ...extraCommands],
    execute: async (name) => (name === 'agent.spawn' ? { agent: { agentId: 'helper-1', parentId: 'main', status: 'running' } } : execute(name)) as Record<string, unknown>,
    say: () => undefined,
    connected: () => undefined,
    use: () => undefined,
    trace,
    requestApproval: async () => { throw new Error('묻지 않는다'); },
    takeAdditions: () => additions.splice(0),
    takeMarkAnswers: () => [],
    nextWake: async () => ({ job: null }),
  };
  await createRuntimeAgentProvider({ id: 'x', open: () => createDirectApiProvider({ baseUrl: 'https://x.test/v1', defaultModel: 'm', apiKey: SECRET, fetchImpl }), inspect: async () => ({ name: null, models: [], meters: null }) }).run(task);
  trace({ kind: 'end', how: 'done' });
  return parseTrace(lines.join('\n'));
}
const verdicts = (entries: readonly TraceEntry[]) => Object.fromEntries(checkTrace(entries).map(({ id, verdict }) => [id, verdict]));
const detailsOf = (entries: readonly TraceEntry[], id: string) => checkTrace(entries).find((check) => check.id === id)!.details.join('\n');

const GOOD = (): Reply[] => [
  { calls: [['document_read', { uri: '글.md' }], ['document_read', { uri: '둘.md' }]] },
  { calls: [['agent_spawn', { brief: BRIEF }]] },
  { calls: [['document_read', { uri: '표.md' }]] },
  { text: '보조의 결론은 42' },
  { calls: [['document_applyBlocks', { uri: '글.md' }]] },
  { calls: [['document_read', { uri: '글.md' }]] },
  { calls: [['task_finish', {}]] },
  { text: '고쳤습니다' },
];
const steer = () => [{ text: '짧게', when: 'now', context: [] }] as unknown as Addition[];

describe('에이전트가 맞게 도는지 원문으로 점검한다', () => {
  it('규칙 팩, 도구, 보조, 더한 말까지 제대로 돌면 모두 맞음이다', async () => {
    const entries = await record(GOOD(), { execute: (name) => ({ from: name, 글: '따옴표 " 와\n줄' }), additions: steer() });
    expect(verdicts(entries)).toEqual({
      'pack.parts': 'ok', 'pack.recipe': 'ok', 'pack.mentions': 'ok', 'input.prompt': 'ok', 'input.tools': 'ok',
      'react.run': 'ok', 'react.observe': 'ok', 'react.memory': 'ok', 'react.steer': 'ok', 'react.answer': 'ok', 'react.repeat': 'none',
      'loop.reread': 'ok', 'loop.finish': 'ok', 'loop.helper': 'ok', end: 'ok',
    });
    const [main, helper] = readTurns(entries);
    expect(main!.start.parts.filter(({ source }) => source === 'pack').map(({ name }) => name)).toEqual([
      'core:rules/workspace-head.md', 'desktop:rules/show.md', 'desktop:rules/work.md', 'desktop:rules/evidence.md', 'desktop:rules/loop.md', 'webPage:rules/webPage.md', 'workspace:rules/workspace.md', 'core:sandbox/rules.md', 'core:rules/workspace-tail.md',
    ]);
    expect([main!.rounds.length, helper!.rounds.length]).toEqual([6, 2]);
    expect(helper!.start.tools.map(({ name }) => name)).not.toContain('document.applyBlocks');
    expect(JSON.stringify(entries)).not.toContain('sk-not');
  });

  it('모델이 규칙대로 하지 않으면 살펴볼 것으로 짚는다', async () => {
    const entries = await record([
      { calls: [['document_read', { uri: '없음.md' }]] }, { calls: [['document_read', { uri: '없음.md' }]] },
      { calls: [['document_applyBlocks', { uri: '글.md' }]] }, { text: '끝' },
    ], { execute: (name) => { if (name === 'document.read') throw new Error('없는 "문서"'); return {}; } });
    expect(verdicts(entries)).toMatchObject({ 'react.repeat': 'warn', 'loop.reread': 'warn', 'loop.finish': 'warn', 'react.observe': 'ok', 'react.run': 'ok' });
    expect(detailsOf(entries, 'loop.reread')).toContain('글.md');
  });

  it('없는 도구를 부른 것도 드러난다', async () => {
    const entries = await record([{ calls: [['document_burn', {}]] }, { text: '끝' }]);
    expect(verdicts(entries)['react.run']).toBe('bad');
    expect(detailsOf(entries, 'react.run')).toContain('document_burn');
  });

  // 일부러 망가뜨린다. 점검이 정말 잡는지 본다
  const breakSent = (entries: TraceEntry[], change: (body: { messages: { role: string; content: string }[]; tools: unknown[] }, index: number) => void) => {
    entries.filter((entry) => entry.kind === 'exchange').filter(({ direction }) => direction === 'sent').forEach(({ body }, index) => change(body as never, index));
    return entries;
  };
  it.each<[string, string, (entries: TraceEntry[]) => TraceEntry[]]>([
    ['pack.parts', '규칙 한 조각이 빠짐', (entries) => breakSent(entries, ({ messages }) => void (messages[0]!.content = messages[0]!.content.replace('## 스스로 확인하기', '')))],
    ['input.tools', '도구 하나가 빠짐', (entries) => breakSent(entries, ({ tools }) => void tools.shift())],
    ['input.prompt', '앞 대화가 빠짐', (entries) => breakSent(entries, ({ messages }) => void messages.splice(1, 1))],
    ['react.observe', '결과가 바뀜', (entries) => breakSent(entries, ({ messages }) => messages.forEach((message) => message.role === 'tool' && (message.content = '{}')))],
    ['react.memory', '앞의 말을 잊음', (entries) => breakSent(entries, ({ messages }, index) => void (index === 1 && messages.splice(2, 1)))],
    ['react.steer', '더한 말이 사라짐', (entries) => breakSent(entries, ({ messages }) => messages.forEach((message) => message.content?.includes('짧게') && (message.content = '')))],
    ['react.answer', '돌아온 것이 없음', (entries) => entries.filter((entry) => entry !== entries.findLast((each) => each.kind === 'exchange'))],
    ['react.run', '부른 기록이 없이 실행됨', (entries) => entries.map((entry) => (entry.kind === 'exchange' && entry.direction === 'received' ? { ...entry, body: [] } : entry))],
    ['pack.recipe', '보조가 맨 위의 규칙을 받음', (entries) => entries.map((entry) => (entry.kind === 'turn' ? { ...entry, recipe: 'main' } : entry))],
    ['loop.helper', '보조의 결론이 사라짐', (entries) => entries.map((entry) => (entry.kind === 'tool' && entry.name === 'agent.spawn' ? { ...entry, output: {} } : entry))],
    ['end', '갑자기 끊김', (entries) => entries.map((entry) => (entry.kind === 'end' ? { ...entry, how: 'cut' } : entry))],
  ])('%s: %s', async (id, _, damage) => {
    expect(verdicts(damage(await record(GOOD(), { execute: (name) => ({ from: name }), additions: steer() })))[id]).toBe('bad');
  });

  it('필요한 도구가 있으면 키워드 트리거 없이도 pinpoint-reading 스킬이 프롬프트에 항상 들어간다', async () => {
    const entries = await record(
      [{ calls: [['document_find', { uri: '글.md' }]] }, { calls: [['document_mark', { marks: [] }]] }, { text: '핵심은 5가지입니다.' }],
      {
        prompt: '이 회의에서 핵심 내용은 몇 개나 나오나',
        extraCommands: [command('files.find', 'read'), command('document.mark', 'read')],
      },
    );
    expect(verdicts(entries)).toMatchObject({ 'pack.parts': 'ok', 'pack.mentions': 'ok', 'react.answer': 'ok', end: 'ok' });
    const [main] = readTurns(entries);
    expect(main!.start.parts.some(({ source, name, text }) => source === 'pack' && name === 'blocknote-markdown:skills/pinpoint_reading/SKILL.md' && text.includes('# SKILL: pinpoint-reading'))).toBe(true);
  });

  it('document.mark 도구가 없으면 pinpoint-reading 스킬을 붙이지 않는다', async () => {
    const entries = await record(
      [{ calls: [['document_read', { uri: '글.md' }]] }, { text: '확인했습니다.' }],
      { prompt: '이 회의에서 핵심 내용은 몇 개나 나오나' },
    );
    const [main] = readTurns(entries);
    expect(main!.start.parts.some(({ name }) => name.includes('pinpoint_reading'))).toBe(false);
  });

  it('잘린 줄은 넘어가고, 키는 가린다', () => {
    const line = toTraceLine({ kind: 'steer', agentId: 'main', turn: 1, text: `앞 ${SECRET} 뒤` }, SECRET, 1);
    expect(parseTrace(`${line}\n{"at":2,"kind":"st`)).toEqual([{ at: 1, kind: 'steer', agentId: 'main', turn: 1, text: '앞 *** 뒤' }]);
  });
});
