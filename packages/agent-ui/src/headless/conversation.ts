import type { AgentPort, AgentUiEvent, ChatMessage, ConversationState, MessagePart, PendingApproval, ToolRecord } from './types';

export interface Conversation {
  getState(): ConversationState;
  subscribe(listener: () => void): () => void;
  /** 비었거나 실행 중이면 false. 끝날 때까지 기다리려면 돌려준 약속을 쓴다 */
  send(prompt: string): Promise<boolean>;
  cancel(): void;
  approve(): void;
  reject(): void;
  /** 앱이 agent-runtime의 approve에 넘긴다. 사용자가 고를 때까지 기다린다 */
  requestApproval(request: PendingApproval): Promise<boolean>;
}

function appendText(parts: readonly MessagePart[], delta: string): MessagePart[] {
  const last = parts.at(-1);
  if (last?.type === 'text') return [...parts.slice(0, -1), { type: 'text', text: last.text + delta }];
  return [...parts, { type: 'text', text: delta }];
}

export function createConversation(port: AgentPort): Conversation {
  let state: ConversationState = { phase: 'idle', messages: [], tools: [], approval: null };
  let run: ReturnType<AgentPort['run']> | undefined;
  let answer: ((allowed: boolean) => void) | undefined;
  let nextId = 0;
  const listeners = new Set<() => void>();

  const update = (patch: Partial<ConversationState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const updateReply = (change: (reply: ChatMessage) => ChatMessage) =>
    state.messages.map((message, index) => (index === state.messages.length - 1 ? change(message) : message));
  const updateTool = (callId: string, patch: Partial<ToolRecord>) =>
    state.tools.map((tool) => (tool.callId === callId ? { ...tool, ...patch } : tool));

  const settleApproval = (allowed: boolean) => {
    const settle = answer;
    if (!settle) return;
    answer = undefined;
    update({ approval: null, phase: run ? 'running' : 'idle' });
    settle(allowed);
  };

  const finish = (end: NonNullable<ChatMessage['end']>, error?: string) => {
    run = undefined;
    settleApproval(false);
    update({
      phase: 'idle',
      messages: updateReply((reply) => ({ ...reply, end, error })),
      // 결과를 받지 못한 도구가 계속 도는 것처럼 보이지 않게 한다
      tools: state.tools.map((tool) => (tool.status === 'running' ? { ...tool, status: 'failed' } : tool)),
    });
  };

  const apply = (event: AgentUiEvent) => {
    switch (event.type) {
      case 'text':
        return update({ messages: updateReply((reply) => ({ ...reply, parts: appendText(reply.parts, event.delta) })) });
      case 'tool_call':
        return update({
          tools: [...state.tools, { callId: event.callId, name: event.name, input: event.input, status: 'running' }],
          messages: updateReply((reply) => ({ ...reply, parts: [...reply.parts, { type: 'tool', callId: event.callId }] })),
        });
      case 'tool_result':
        return update({
          tools: updateTool(
            event.callId,
            event.result.ok ? { status: 'done', output: event.result.output } : { status: 'failed', error: event.result.error },
          ),
        });
      case 'done':
        return finish('done');
      case 'error':
        return event.code === 'cancelled' ? finish('cancelled') : finish('failed', event.message);
    }
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    async send(raw) {
      const prompt = raw.trim();
      if (!prompt || run) return false;
      const current = (run = port.run(prompt));
      const id = (nextId += 1);
      update({
        phase: 'running',
        messages: [
          ...state.messages,
          { id: `user-${id}`, role: 'user', parts: [{ type: 'text', text: prompt }] },
          { id: `assistant-${id}`, role: 'assistant', parts: [] },
        ],
      });
      try {
        for await (const event of current.events) {
          // 취소한 뒤 늦게 온 이벤트가 다음 답변에 섞이지 않게 한다
          if (run !== current) return true;
          apply(event);
          // done이나 error로 끝났으면 통로가 닫히기를 기다리지 않는다
          if (run !== current) return true;
        }
        if (run === current) finish('done');
      } catch (error) {
        if (run === current) finish('failed', error instanceof Error ? error.message : String(error));
      }
      return true;
    },

    cancel() {
      const current = run;
      if (!current) return;
      finish('cancelled');
      current.cancel();
    },

    approve: () => settleApproval(true),
    reject: () => settleApproval(false),

    requestApproval(approval) {
      // 실행 중이 아니거나 이미 묻고 있으면 안전하게 거절한다
      if (!run || answer) return Promise.resolve(false);
      return new Promise((resolve) => {
        answer = resolve;
        update({ approval, phase: 'awaiting-approval' });
      });
    },
  };
}
