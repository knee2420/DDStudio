import { describe, expect, it } from 'vitest';
import { createConversation, createConversationList, type AgentUiEvent, type RunContext } from '../src/index';

/** 이벤트를 하나씩 직접 넣는 포트 */
function setup() {
  const runs: { prompt: string; context: RunContext; push: (event: AgentUiEvent) => Promise<void>; fail: (e: Error) => void; cancelled: boolean }[] = [];
  const conversation = createConversation({
    run(prompt, context) {
      const queue: AgentUiEvent[] = [];
      let wake = () => {};
      let failure: Error | undefined;
      const run = {
        prompt,
        context,
        cancelled: false,
        async push(event: AgentUiEvent) {
          queue.push(event);
          wake();
          await new Promise((resolve) => setTimeout(resolve));
        },
        fail(error: Error) {
          failure = error;
          wake();
        },
      };
      runs.push(run);
      return {
        cancel: () => void (run.cancelled = true),
        events: (async function* () {
          for (;;) {
            if (failure) throw failure;
            const event = queue.shift();
            if (event) yield event;
            else await new Promise<void>((resolve) => (wake = resolve));
          }
        })(),
      };
    },
  });
  return { conversation, runs, reply: () => conversation.getState().messages.at(-1)! };
}

describe('대화 (화면 없이)', () => {
  it('조각을 이어 붙이고 도구 뒤의 글은 따로 둔다', async () => {
    const { conversation, runs, reply } = setup();
    const sent = conversation.send('  안녕  ');
    for (const event of [
      { type: 'text', delta: '하나' },
      { type: 'text', delta: '둘' },
      { type: 'tool_call', callId: 'c', name: 't', input: {} },
      { type: 'tool_result', callId: 'c', name: 't', result: { ok: true, output: 1 } },
      { type: 'text', delta: '셋' },
      { type: 'done' },
    ] satisfies AgentUiEvent[]) await runs[0]!.push(event);
    expect(await sent).toBe(true);
    expect(conversation.getState()).toMatchObject({
      phase: 'idle',
      messages: [
        { role: 'user', parts: [{ text: '안녕' }] },
        { role: 'assistant', end: 'done', parts: [{ text: '하나둘' }, { callId: 'c' }, { text: '셋' }] },
      ],
      tools: [{ status: 'done', output: 1 }],
    });
  });

  it('빈 글과 실행 중에는 보내지 않는다', async () => {
    const { conversation, runs } = setup();
    expect(await conversation.send('   ')).toBe(false);
    void conversation.send('a');
    expect(await conversation.send('b')).toBe(false);
    expect(runs).toHaveLength(1);
  });

  it('취소하면 바로 멈추고, 늦게 온 이벤트는 다음 답변에 섞이지 않는다', async () => {
    const { conversation, runs, reply } = setup();
    void conversation.send('a');
    await runs[0]!.push({ type: 'tool_call', callId: 'c', name: 't', input: {} });
    conversation.cancel();
    expect(runs[0]!.cancelled).toBe(true);
    expect(reply().end).toBe('cancelled');
    expect(conversation.getState().tools[0]?.status).toBe('failed');

    void conversation.send('b');
    await runs[0]!.push({ type: 'text', delta: '늦은 글' });
    await runs[1]!.push({ type: 'text', delta: '새 글' });
    expect(reply().parts).toEqual([{ type: 'text', text: '새 글' }]);
  });

  it('승인과 거절을 돌려주고, 승인을 기다리다 취소하면 거절한다', async () => {
    const { conversation } = setup();
    void conversation.send('a');
    const request = { toolName: 'w', input: {} };
    const first = conversation.requestApproval(request);
    expect(conversation.getState()).toMatchObject({ phase: 'awaiting-approval', approval: request });
    conversation.approve();
    expect(await first).toBe(true);
    expect(conversation.getState()).toMatchObject({ phase: 'running', approval: null });

    const second = conversation.requestApproval(request);
    conversation.reject();
    expect(await second).toBe(false);

    const third = conversation.requestApproval(request);
    conversation.cancel();
    expect(await third).toBe(false);
    expect(await conversation.requestApproval(request)).toBe(false);
  });

  it('통로가 끊기면 실패로 끝나고 다시 보낼 수 있다', async () => {
    const { conversation, runs, reply } = setup();
    const sent = conversation.send('a');
    runs[0]!.fail(new Error('끊김'));
    await sent;
    expect(reply()).toMatchObject({ end: 'failed', error: '끊김' });
    expect(conversation.getState().phase).toBe('idle');
    void conversation.send('b');
    expect(runs).toHaveLength(2);
  });
});

const text = (delta: string): AgentUiEvent => ({ type: 'text', delta });
const DONE: AgentUiEvent = { type: 'done' };

describe('갈래', () => {
  it('다시 만들면 이전 답이 남고, 오가며 볼 수 있다', async () => {
    const { conversation, runs, reply } = setup();
    void conversation.send('질문');
    await runs[0]!.push(text('첫 답'));
    await runs[0]!.push(DONE);
    const question = conversation.getState().messages[0]!;
    const first = reply().id;

    void conversation.regenerate(question.id);
    await runs[1]!.push(text('둘째 답'));
    expect(conversation.showBranch(first)).toBe(false);
    await runs[1]!.push(DONE);
    expect(runs[1]).toMatchObject({ prompt: '질문', context: { history: [], rewound: true } });
    expect(conversation.getState().messages).toMatchObject([{ id: question.id }, { parts: [{ text: '둘째 답' }] }]);
    expect(conversation.getState().tree).toHaveLength(3);

    expect(conversation.showBranch(first)).toBe(true);
    expect(reply().parts).toEqual([{ type: 'text', text: '첫 답' }]);
    // 다른 갈래로 옮겨 이어 가면 에이전트의 기억과 어긋난다고 알린다
    void conversation.send('이어서');
    expect(runs[2]!.context).toMatchObject({ rewound: true, history: [{ id: question.id }, { id: first }] });
  });

  it('고쳐 보내면 그 자리부터 새 갈래가 된다', async () => {
    const { conversation, runs } = setup();
    for (const [index, prompt] of ['하나', '둘'].entries()) {
      void conversation.send(prompt);
      expect(runs[index]!.context.rewound).toBe(false);
      await runs[index]!.push(DONE);
    }
    const second = conversation.getState().messages[2]!;
    void conversation.edit(second.id, { text: '셋' });
    expect(conversation.getState().messages.map((m) => m.parts[0])).toMatchObject([{ text: '하나' }, undefined, { text: '셋' }, undefined]);
    expect(conversation.getState().tree).toHaveLength(6);
    expect(await conversation.edit('없는 메시지', { text: 'x' })).toBe(false);
  });

  it('저장한 대화를 다시 열어 이어 간다', async () => {
    const before = setup();
    void before.conversation.send('질문');
    await before.runs[0]!.push(DONE);
    const { tree, headId, tools } = before.conversation.getState();
    let context: RunContext | undefined;
    const reopened = createConversation({ run: (_, c) => ((context = c), { cancel() {}, events: (async function* () { yield DONE; })() }) }, { tree, headId, tools });
    expect(reopened.getState().messages).toEqual(tree);
    await reopened.send('이어서');
    expect(context).toMatchObject({ rewound: false, history: tree });
    expect(new Set(reopened.getState().tree.map((m) => m.id)).size).toBe(4);
  });
});

describe('대기 줄', () => {
  it('답이 끝나면 차례로 보내고, 멈추면 저절로 보내지 않는다', async () => {
    const { conversation, runs } = setup();
    for (const prompt of ['하나', '둘', '셋']) conversation.submit({ text: prompt });
    expect(conversation.getState().queue.map((q) => q.text)).toEqual(['둘', '셋']);
    await runs[0]!.push(DONE);
    expect(runs[1]!.prompt).toBe('둘');
    conversation.cancel();
    await runs[1]!.push(DONE);
    expect(runs).toHaveLength(2);
    expect(conversation.getState()).toMatchObject({ phase: 'idle', queue: [{ text: '셋' }] });
    conversation.removeQueued(conversation.getState().queue[0]!.id);
    expect(conversation.getState().queue).toEqual([]);
  });

  it('지금 보내기는 하던 일이 닫힌 다음에 시작한다', async () => {
    const { conversation, runs } = setup();
    for (const prompt of ['하나', '둘', '셋']) conversation.submit({ text: prompt });
    conversation.sendQueuedNow(conversation.getState().queue[1]!.id);
    expect(runs[0]!.cancelled).toBe(true);
    expect(runs).toHaveLength(1);
    await runs[0]!.push({ type: 'error', code: 'cancelled', message: '' });
    expect(runs[1]!.prompt).toBe('셋');
    expect(conversation.getState().queue.map((q) => q.text)).toEqual(['둘']);
  });

  it('시작하지 못해도 보낸 글이 남는다', async () => {
    const conversation = createConversation({ run() { throw new Error('연결 안 됨'); } });
    await conversation.send('질문');
    expect(conversation.getState()).toMatchObject({ phase: 'idle', messages: [{ parts: [{ text: '질문' }] }, { end: 'failed', error: '연결 안 됨' }] });
  });
});

describe('대화 목록', () => {
  const setupList = () => {
    const all = new Map<string, ReturnType<typeof setup>>();
    let n = 0;
    const list = createConversationList({
      createId: () => `c${(n += 1)}`,
      load(id) {
        const made = setup();
        all.set(id, made);
        return made.conversation;
      },
    });
    const item = (id: string) => list.getState().items.find((other) => other.id === id);
    return { list, all, item };
  };

  it('첫 메시지가 이름이 되고, 다른 대화를 보는 동안에도 상태가 바뀐다', async () => {
    const { list, all, item } = setupList();
    list.create();
    expect(list.getState().items).toHaveLength(1);
    void list.current().send('기획서 검토');
    list.create();
    expect(list.getState().currentId).toBe('c2');
    expect(item('c1')).toMatchObject({ title: '기획서 검토', phase: 'running' });
    await all.get('c1')!.runs[0]!.push(DONE);
    expect(item('c1')!.phase).toBe('idle');
    list.rename('c1', '  검토  ');
    list.rename('c1', '  ');
    expect(item('c1')!.title).toBe('검토');
  });

  it('보던 대화를 보관하거나 지우면 다른 대화를 연다', () => {
    const { list, all, item } = setupList();
    void list.current().send('a');
    list.create();
    list.archive('c2');
    expect(list.getState().currentId).toBe('c1');
    list.remove('c1');
    expect(all.get('c1')!.runs[0]!.cancelled).toBe(true);
    expect(list.getState().currentId).toBe('c3');
    list.unarchive('c2');
    expect(item('c2')!.archived).toBe(false);
    expect(item('c1')).toBeUndefined();
  });

  it('다른 대화를 보는 동안 백그라운드 실행이 끝나면 자동으로 안 읽음(unread)이 켜지고, 열면 꺼진다', async () => {
    const { list, all, item } = setupList();
    void list.current().send('백그라운드 분석');
    list.create();
    expect(list.getState().currentId).toBe('c2');
    await all.get('c1')!.runs[0]!.push(DONE);
    expect(item('c1')).toMatchObject({ phase: 'idle', unread: true });
    list.open('c1');
    expect(item('c1')!.unread).toBe(false);
    list.markUnread('c1', true);
    expect(item('c1')!.unread).toBe(true);
    list.pin('c1', true);
    expect(list.getState().items[0]!.id).toBe('c1');
    expect(item('c1')!.pinned).toBe(true);
  });
});

describe('다른 데에 딸린 대화', () => {
  const inline = { id: 'i1', title: '고쳐 줘', archived: false, kind: 'inline', targetUri: '글.md' };
  const make = (saved: Parameters<typeof createConversationList>[0]['saved'] = []) => {
    let n = 0;
    return createConversationList({ createId: () => `c${(n += 1)}`, load: () => createConversation({ run() { throw new Error('안 씀'); } }), saved });
  };
  it('넣어도 보던 대화는 그대로이고, 저절로 열리지 않는다', () => {
    const list = make([inline]);
    expect(list.getState().currentId).toBe('c1');
    list.add({ ...inline, id: 'i2' });
    list.add({ ...inline, id: 'i2', title: '두 번은 안 됨' });
    expect(list.getState().currentId).toBe('c1');
    expect(list.getState().items.filter(({ id }) => id === 'i2').map(({ title }) => title)).toEqual(['고쳐 줘']);
    list.update('i2', { targetUri: '옮김.md', metadata: { state: 'done' } });
    expect(list.getState().items.find(({ id }) => id === 'i2')).toMatchObject({ targetUri: '옮김.md', metadata: { state: 'done' } });
  });
  it('딸린 대화를 보다가 새 대화를 누르면 쓰지 않은 빈 대화를 다시 쓴다', () => {
    const list = make([inline]);
    list.current();
    list.open('i1');
    list.create();
    expect(list.getState().currentId).toBe('c1');
    list.open('i1');
    list.archive('i1');
    expect(list.getState().currentId).toBe('c1');
  });
});

describe('앱이 잇는 자리', () => {
  const never = { [Symbol.asyncIterator]: () => ({ next: () => new Promise<never>(() => {}) }) };
  it('하던 일에 말을 전한다. 전하지 못하면 줄로 돌아간다', async () => {
    let fail = false;
    const told: string[] = [];
    const conversation = createConversation({
      run: () => ({ events: never, cancel: () => {} }),
      steer: async ({ text }) => {
        if (fail) throw new Error('끝남');
        told.push(text);
      },
    });
    void conversation.send('시작');
    conversation.submit({ text: '짧게' });
    conversation.sendQueuedNow(conversation.getState().queue[0]!.id);
    expect(conversation.getState()).toMatchObject({ phase: 'running', queue: [], messages: [{}, { parts: [{ type: 'addition', text: '짧게' }] }] });
    expect(told).toEqual(['짧게']);
    fail = true;
    conversation.submit({ text: '길게' });
    conversation.sendQueuedNow(conversation.getState().queue[0]!.id);
    await new Promise((resolve) => setTimeout(resolve));
    expect(conversation.getState().queue.map(({ text }) => text)).toEqual(['길게']);
    expect(conversation.getState().messages[1]!.parts).toHaveLength(1);
  });
  it('불러오는 동안에는 보내지 못하고, 온 뒤에는 번호가 이어진다', async () => {
    const saved = { headId: 'assistant-7', tools: [], tree: [{ id: 'user-6', parentId: null, role: 'user' as const, parts: [] }, { id: 'assistant-7', parentId: 'user-6', role: 'assistant' as const, parts: [], end: 'done' as const }] };
    const conversation = createConversation({ run: () => ({ events: never, cancel: () => {} }) }, Promise.resolve(saved));
    expect(conversation.getState().loading).toBe(true);
    expect(await conversation.send('이르다')).toBe(false);
    expect(conversation.getState().loading).toBe(false);
    void conversation.send({ text: '이어서', extra: { a: 1 } });
    expect(conversation.getState().messages.map(({ id }) => id)).toEqual(['user-6', 'assistant-7', 'user-8', 'assistant-9']);
    expect(conversation.getState().messages[2]!.extra).toEqual({ a: 1 });
  });
});
