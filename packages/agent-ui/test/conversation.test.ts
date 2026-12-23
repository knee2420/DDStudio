import { describe, expect, it } from 'vitest';
import { createConversation, type AgentUiEvent } from '../src/index';

/** 이벤트를 하나씩 직접 넣는 포트 */
function setup() {
  const runs: { push: (event: AgentUiEvent) => Promise<void>; fail: (e: Error) => void; cancelled: boolean }[] = [];
  const conversation = createConversation({
    run() {
      const queue: AgentUiEvent[] = [];
      let wake = () => {};
      let failure: Error | undefined;
      const run = {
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
