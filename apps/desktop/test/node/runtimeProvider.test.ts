import type { AgentProvider as RuntimeProvider, ProviderEvent, ProviderRequest } from 'agent-runtime';
import { CommandInfo, TaskRequest, type Addition, type Answer } from 'contracts';
import { describe, expect, it, vi } from 'vitest';
import type { BackendUse } from '../../src/platform/agentBackends/common/agentBackends';
import type { AgentSaying, AgentTask } from '../../src/platform/agentHost/common/agentProvider';
import { toTraceLine } from '../../src/platform/agentTrace/common/agentTrace';
import { AppError } from '../../src/platform/ipc/common/appError';
import { isAppTool } from '../../src/sessions/contrib/providers/runtime/common/appToolName';
import { createRuntimeAgentProvider } from '../../src/sessions/contrib/providers/runtime/node/runtimeProvider';
import { readRateMeters } from '../../src/sessions/contrib/providers/openaiApi/common/rateMeters';
import { toBackendMeters } from '../../src/sessions/contrib/providers/acp/common/quotaMeters';

const command = (id: string, access: 'read' | 'record' | 'edit' = 'read', long = false) => CommandInfo.parse({ id, title: id, description: `${id} 설명`, inputSchema: { $schema: 'x', type: 'object', properties: { uri: { type: 'string' } } }, outputSchema: {}, callers: ['agent'], say: { doing: '', done: '', failed: '' }, access, long });
const COMMANDS = [command('document.read'), command('document.applyBlocks', 'edit'), command('agent.spawn', 'record'), command('agent.finish', 'record'), command('agent.askUser', 'record'), command('evaluation.save', 'record'), command('task.read')];

interface Setup {
  script: (request: ProviderRequest, call: (name: string, input?: unknown) => Promise<unknown>) => AsyncGenerator<ProviderEvent>;
  request?: Partial<TaskRequest>;
  execute?: (command: string, input: Record<string, unknown>) => unknown;
  answer?: Partial<Answer>;
  additions?: Addition[];
  beginHelper?: () => Promise<void>;
  helperSignal?: AbortSignal;
  commands?: CommandInfo[];
}
function setup({ script, request = {}, execute = () => ({}), answer = {}, additions = [], beginHelper = async () => undefined, helperSignal = new AbortController().signal, commands = COMMANDS }: Setup) {
  const said: AgentSaying[] = [];
  const uses: Omit<BackendUse, 'taskId' | 'agentId' | 'backendId'>[] = [];
  const calls: string[] = [];
  const traced: string[] = [];
  const asked: string[] = [];
  const abort = new AbortController();
  const requests: ProviderRequest[] = [];
  const runtime: RuntimeProvider = {
    id: 'fake',
    run: (given) => {
      requests.push(given);
      return script(given, (name, input = {}) => given.tools.find((tool) => tool.name === name)!.call(input));
    },
  };
  const task: AgentTask = {
    request: TaskRequest.parse({
      taskId: 't', conversationId: 'c', prompt: '고쳐 줘', context: [], activeDocument: '글.md', openDocuments: ['글.md', '둘.md'], snapshotIds: [], claimId: null, allowed: [],
      scope: { uris: [], sourceIds: [], web: 'off' }, permission: 'ask', limits: { minutes: 60, rounds: 5, cost: null }, previousReview: [], resume: false, ...request,
    }),
    backend: { backendId: 'b', provider: 'fake', model: 'm', fields: {}, secret: 'sk-비밀', price: { input: 1, output: 2 }, workFolder: '.' },
    history: [{ role: 'user', text: '앞 질문' }, { role: 'assistant', text: '앞 답' }],
    signal: abort.signal,
    beginHelper: () => (calls.push('beginHelper'), beginHelper()),
    signalOf: () => helperSignal,
    commands: async () => commands,
    execute: async (name, input) => {
      calls.push(name);
      return (await execute(name, input)) as Record<string, unknown>;
    },
    image: async (imageId) => {
      if (imageId === '없음') throw new AppError('not_found', '그림이 없습니다');
      return `그림:${imageId}`;
    },
    say: (saying) => void said.push(saying),
    connected: () => undefined,
    use: (use) => void uses.push(use),
    trace: (body) => void traced.push(toTraceLine(body, 'sk-비밀')),
    requestApproval: async (ask) => (asked.push(ask.kind), { askId: 'a', choiceIds: [], text: null, skipped: false, ...answer }) as Answer,
    takeAdditions: () => additions.splice(0),
    takeMarkAnswers: () => [],
    nextWake: async () => ({ job: null }),
  };
  const run = () => createRuntimeAgentProvider({ id: 'fake', open: () => runtime, inspect: async () => ({ name: null, models: [], meters: null }) }).run(task);
  return { run, abort, requests, traced, calls, asked, uses, text: (kind = 'text') => said.filter((each) => each.kind === kind).map((each) => each.text).join('') };
}
const say = (delta: string): ProviderEvent => ({ type: 'text', delta });

describe('앱의 일을 agent-runtime으로 돌린다', () => {
  it('화면을 찍는 도구의 그림은 모델에게 그림으로 간다. 읽지 못한 그림은 뺀다', async () => {
    const results: unknown[] = [];
    const { run } = setup({
      commands: [command('web.capturePage'), command('workspace.viewImage'), command('document.read')],
      execute: (name) => (name === 'web.capturePage' ? { shots: [{ imageId: '하나' }, { imageId: '없음' }] } : { imageId: '하나' }),
      async *script(_, call) {
        results.push(await call('web.capturePage'), await call('workspace.viewImage'), await call('document.read'));
        yield say('봄');
      },
    });
    await run();
    expect(results).toEqual([
      { ok: true, output: { shots: [{ imageId: '하나' }, { imageId: '없음' }] }, images: [{ mimeType: 'image/png', data: '그림:하나' }] },
      { ok: true, output: { imageId: '하나' }, images: [{ mimeType: 'image/png', data: '그림:하나' }] },
      { ok: true, output: { imageId: '하나' } },
    ]);
  });

  it('단계의 시간은 앞 단계나 도구가 끝난 때부터, 합계의 시간은 처음부터 잰다', async () => {
    const wait = () => new Promise((resolve) => setTimeout(resolve, 60));
    const usage = { input: 1, output: 1 };
    const { run, uses } = setup({
      async *script() {
        await wait();
        yield say('가');
        yield { type: 'usage', usage };
        await wait();
        yield { type: 'usage', usage };
        await wait();
        yield { type: 'usage', usage, wholeTurn: true };
      },
    });
    await run();
    expect(uses.map(({ wholeTurn }) => wholeTurn)).toEqual([false, false, true]);
    const [first, second, whole] = uses.map(({ durationMs }) => durationMs!) as [number, number, number];
    expect(whole).toBeGreaterThanOrEqual(first + second);
    expect(second).toBeLessThan(whole - first + 1);
    expect(uses.map(({ firstChunkMs }) => firstChunkMs === null)).toEqual([false, true, false]);
  });
  it('부탁, 화면, 앞 대화, 규칙을 함께 주고 쓴 양을 알린다', async () => {
    const { run, requests, text, uses } = setup({ async *script() { yield say('네'); yield { type: 'usage', usage: { input: 1_000_000, output: 500_000 } }; } });
    await run();
    const [{ prompt, instruction, history, tools }] = requests as [ProviderRequest];
    expect(prompt).toMatch(/지금 보는 문서: 글\.md[^]*열린 문서: 둘\.md[^]*## 부탁\n고쳐 줘$/);
    expect(instruction).toContain('사람이 보고 승인해야');
    expect(history!.map((turn) => turn.text)).toEqual(['앞 질문', '앞 답']);
    // 앱이 스스로 부르는 것은 모델에게 보이지 않는다
    expect(tools.map((tool) => tool.name)).toEqual(['document.read', 'document.applyBlocks', 'agent.spawn', 'agent.askUser', 'evaluation.save']);
    expect(tools[0]!.inputSchema).toEqual({ type: 'object', properties: { uri: { type: 'string' } } });
    expect(text()).toBe('네');
    expect(uses).toMatchObject([{ model: 'm', cost: 2, tokens: { input: 1_000_000, output: 500_000 } }]);
  });

  it('도구가 실패하면 까닭과 다음 방법을 모델이 읽고, 키는 어디에도 나오지 않는다', async () => {
    let seen: unknown;
    const { run } = setup({
      async *script(_, call) { seen = await call('document.read'); yield say(''); throw new Error('401 sk-비밀 거절'); },
      execute: () => { throw new AppError('not_found', '없는 문서', { hint: '먼저 찾으세요' }); },
    });
    const failure = await run().then(() => null, (error: AppError) => error);
    expect(seen).toEqual({ ok: false, error: '[not_found] 없는 문서. 먼저 찾으세요' });
    expect(failure).toBeInstanceOf(AppError);
    expect(JSON.stringify([failure!.message, failure!.hint])).toContain('***');
    expect(JSON.stringify([failure!.message, failure!.hint])).not.toContain('sk-비밀');
  });

  it('멈추면 cancelled로 끝난다', async () => {
    const { run, abort } = setup({ async *script({ signal }) { yield say('가'); await new Promise((resolve) => signal.addEventListener('abort', resolve)); } });
    setTimeout(() => abort.abort(), 20);
    await expect(run()).rejects.toMatchObject({ code: 'cancelled' });
  });

  it('도중에 더한 말: 「지금」은 도구 뒤에, 「끝난 뒤」는 앞 답을 기억한 채 이어서', async () => {
    const add = (text: string, when: 'now' | 'after'): Addition => ({ text, when, context: [] }) as unknown as Addition;
    const steered: string[] = [];
    const { run, requests, text } = setup({
      additions: [add('짧게', 'now'), add('영어로도', 'after')],
      async *script(request, call) {
        if (requests.length === 1) {
          await call('document.read');
          steered.push(...request.takeAdditions!().map((each) => each.text));
          yield say('첫 답');
        } else yield say('둘째 답');
      },
    });
    await run();
    expect(steered.join()).toContain('짧게');
    expect(requests).toHaveLength(2);
    expect(requests[1]!.prompt).toContain('영어로도');
    expect(requests[1]!.history!.at(-1)).toMatchObject({ role: 'assistant', text: '첫 답' });
    expect(text()).toBe('첫 답\n\n둘째 답');
  });

  it('평가 횟수가 한도를 넘으면 묻고, 그만하라면 멈춘다', async () => {
    const script: Setup['script'] = async function* (_, call) { for (let i = 0; i < 3; i++) await call('evaluation.save', { round: { number: i } }); yield say('끝까지'); };
    const limits = { minutes: 60, rounds: 2, cost: null };
    const stopped = setup({ script, request: { limits }, answer: { choiceIds: ['stop'] } });
    await expect(stopped.run()).rejects.toMatchObject({ code: 'cancelled' });
    expect(stopped.asked).toEqual(['limit']);
    expect(stopped.calls.filter((each) => each === 'evaluation.save')).toHaveLength(2);
    expect(stopped.text()).toContain('정한 한도에서 멈췄습니다');
    const more = setup({ script, request: { limits }, answer: { choiceIds: ['more'] } });
    await more.run();
    expect(more.calls.filter((each) => each === 'evaluation.save')).toHaveLength(3);
    expect(more.text()).toBe('끝까지');
  });

  it('시간 한도: 도구를 부르지 않고 쓰기만 해도 멈추고, 사람을 기다린 시간은 세지 않는다', async () => {
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const limits = { minutes: 0.2 / 60, rounds: 5, cost: null };
    const writing = setup({ request: { limits }, answer: { choiceIds: ['stop'] }, async *script({ signal }) { while (!signal.aborted) { await wait(10); yield say('.'); } } });
    await expect(writing.run()).rejects.toMatchObject({ code: 'cancelled' });
    expect(writing.asked).toEqual(['limit']);
    const asking = setup({ request: { limits }, execute: (name) => (name === 'agent.askUser' ? wait(500).then(() => ({})) : {}), async *script(_, call) { await call('agent.askUser'); yield say('답'); } });
    await asking.run();
    expect(asking.asked).toEqual([]);
  });

  it('보조는 읽기만 하고 결론을 돌려준다. 보조가 실패해도 맡긴 쪽은 이어 간다', async () => {
    const brief = { goal: '찾기', look: [], doneWhen: '찾으면', returns: '한 줄', known: [], limits: { minutes: 1, rounds: 1, cost: null } };
    for (const fails of [false, true]) {
      let result: unknown;
      const { run, requests, calls } = setup({
        execute: (name) => (name === 'agent.spawn' ? { agent: { agentId: 'h1', parentId: 'main', name: '보조 1', kind: '', status: 'working' } } : {}),
        async *script(_, call) {
          if (requests.length === 1) { result = await call('agent.spawn', { brief }); yield say('모았다'); }
          else if (fails) throw new Error('끊김');
          else yield say('찾았다');
        },
      });
      await run();
      expect(requests[1]!.tools.map((tool) => tool.name)).toEqual(['document.read', 'evaluation.save']);
      expect(result).toMatchObject({ ok: true, output: { agent: { status: fails ? 'failed' : 'done' }, result: expect.stringContaining(fails ? '끊김' : '찾았다') } });
      expect(calls).toContain('agent.finish');
    }
  });

  it('보조는 차례가 온 뒤에 돌고, 사람이 보조만 멈추면 맡긴 쪽은 이어 간다', async () => {
    const brief = { goal: '찾기', look: [], doneWhen: '찾으면', returns: '한 줄', known: [], limits: { minutes: 1, rounds: 1, cost: null } };
    const spawned = { agent: { agentId: 'h1', parentId: 'main', name: '보조 1', kind: '', status: 'working' } };
    for (const when of ['차례를 기다릴 때', '도는 도중']) {
      const helper = new AbortController();
      let result: unknown;
      const { run, requests, calls, text } = setup({
        helperSignal: helper.signal,
        beginHelper: async () => {
          expect(requests).toHaveLength(1);
          if (when !== '차례를 기다릴 때') return;
          helper.abort();
          throw new AppError('cancelled', '멈췄습니다');
        },
        execute: (name) => (name === 'agent.spawn' ? spawned : {}),
        async *script({ signal }, call) {
          if (requests.length === 1) { result = await call('agent.spawn', { brief }); yield say('혼자 마침'); return; }
          setTimeout(() => helper.abort(), 10);
          await new Promise((resolve) => signal.addEventListener('abort', resolve));
        },
      });
      await run();
      expect(calls.filter((name) => name !== 'workspace.readRules'), when).toEqual(['agent.spawn', 'beginHelper', 'agent.finish']);
      expect(result, when).toMatchObject({ ok: true, output: { agent: { status: 'stopped' }, result: expect.stringContaining('사람이 이 보조를 멈췄습니다') } });
      expect(text()).toBe('혼자 마침');
    }
  });

  it('고른 추론 강도를 agent-runtime으로 넘긴다', async () => {
    const abort = new AbortController();
    const requests: ProviderRequest[] = [];
    const runtime: RuntimeProvider = {
      id: 'fake',
      run: (given) => {
        requests.push(given);
        return (async function* () { yield say('네'); })();
      },
    };
    const task: AgentTask = {
      request: TaskRequest.parse({
        taskId: 't-effort', conversationId: 'c', prompt: '안녕', context: [], activeDocument: null, openDocuments: [], snapshotIds: [], claimId: null, allowed: [],
        scope: { uris: [], sourceIds: [], web: 'off' }, permission: 'ask', limits: { minutes: 60, rounds: 5, cost: null }, previousReview: [], resume: false,
      }),
      backend: { backendId: 'b', provider: 'fake', model: 'm', effort: 'high', fields: {}, secret: null, price: null, workFolder: '.' },
      history: [],
      signal: abort.signal,
      beginHelper: async () => undefined,
      signalOf: () => abort.signal,
      commands: async () => [],
      execute: async () => ({}),
      image: async () => '',
      say: () => undefined,
      connected: () => undefined,
      use: () => undefined,
      trace: null,
      requestApproval: async () => ({ askId: 'a', choiceIds: [], text: null, skipped: false }),
      takeAdditions: () => [],
      takeMarkAnswers: () => [],
      nextWake: async () => ({ job: null }),
    };
    await createRuntimeAgentProvider({ id: 'fake', open: () => runtime, inspect: async () => ({ name: null, models: [], meters: null }) }).run(task);
    expect(requests[0]!.reasoningEffort).toBe('high');
  });

  it('이어 하기는 남긴 진행을 함께 전한다', async () => {
    const { run, requests } = setup({ request: { resume: true }, execute: () => ({ run: { todos: [{ text: '남은 일' }], decisions: [], jobIds: [] }, changed: [] }), async *script() { yield say('네'); } });
    await run();
    expect(requests[0]!.prompt).toMatch(/## 이어 하기[^]*남은 일/);
  });
});

it('이름이 꼭 같은 것만 우리 도구다', () => {
  const names = ['document.read'];
  for (const title of ['document_read', 'document.read', 'mcp__ddstudio__document_read', 'ddstudio/document_read']) expect(isAppTool(title, names), title).toBe(true);
  // Antigravity는 서버와 도구의 이름을 값에 적는다
  const relayed = (server: string, tool: string, more = {}) => ({ ServerName: server, ToolName: tool, Arguments: { uri: '글.md' }, ...more });
  expect(isAppTool('MCP Tool document_read', names, relayed('ddstudio', 'document_read'))).toBe(true);
  for (const [title, input] of [
    ['MCP Tool document_read', undefined],
    ['MCP Tool document_read', relayed('other', 'document_read')],
    ['MCP Tool shell', relayed('ddstudio', 'shell')],
    ['MCP Tool document_read', relayed('ddstudio', 'shell')],
    ['rm -rf .', relayed('ddstudio', 'document_read')],
    ['MCP Tool document_read', relayed('ddstudio', 'document_read', { CommandLine: 'rm' })],
  ] as const) expect(isAppTool(title, names, input), `${title} ${JSON.stringify(input)}`).toBe(false);
  for (const title of ['document_read && rm', 'read', 'mcp__other__document_read', 'Run document_read']) expect(isAppTool(title, names), title).toBe(false);
});
it('남은 양은 준 것만 읽는다', () => {
  vi.setSystemTime(0);
  expect(readRateMeters({})).toEqual([]);
  expect(readRateMeters({ 'x-ratelimit-remaining-requests': '3', 'x-ratelimit-limit-requests': '60', 'x-ratelimit-remaining-tokens': '' })).toMatchObject([{ id: 'requests', remaining: 3, limit: 60, usedPercent: 95 }]);
  expect(toBackendMeters([{ poolId: 'p', meters: [{ meterId: 'week', usedPercent: 30 }, { meterId: 'x' }] } as never])).toMatchObject([{ label: 'week', usedPercent: 30, remaining: null }, { usedPercent: null, remaining: null, resetsAt: null }]);
  vi.useRealTimers();
});
