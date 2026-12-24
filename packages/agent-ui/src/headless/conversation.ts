import type {
  AgentPort,
  AgentUiEvent,
  ChatMessage,
  ConversationState,
  Draft,
  MessagePart,
  PendingApproval,
  SavedConversation,
  ToolRecord,
} from './types';

export interface Conversation {
  getState(): ConversationState;
  subscribe(listener: () => void): () => void;
  /** 비었거나 실행 중이면 false. 끝날 때까지 기다리려면 돌려준 약속을 쓴다 */
  send(draft: string | Draft): Promise<boolean>;
  /** 실행 중이면 줄을 세우고, 아니면 바로 보낸다 */
  submit(draft: Draft): void;
  /** 같은 질문으로 답을 하나 더 만든다. 이전 답은 다른 갈래로 남는다 */
  regenerate(userMessageId: string): Promise<boolean>;
  /** 보낸 메시지를 고쳐 다시 보낸다. 이전 것은 다른 갈래로 남는다 */
  edit(userMessageId: string, draft: Draft): Promise<boolean>;
  /** messageId로 끝나는 갈래를 보인다. 실행 중이면 false */
  showBranch(messageId: string): boolean;
  /** 줄 선 메시지를 먼저 보낸다. 포트가 하던 일에 전할 수 있으면 멈추지 않고 전한다 */
  sendQueuedNow(id: string): void;
  removeQueued(id: string): void;
  /** 줄 선 메시지는 남는다. 멈춘 뒤에 저절로 보내지 않는다 */
  cancel(): void;
  approve(): void;
  reject(): void;
  /** 앱이 agent-runtime의 approve에 넘긴다. 사용자가 고를 때까지 기다린다 */
  requestApproval(request: PendingApproval): Promise<boolean>;
}

type Run = ReturnType<AgentPort['run']>;

function appendDelta(parts: readonly MessagePart[], type: 'text' | 'reasoning', delta: string): MessagePart[] {
  const last = parts.at(-1);
  if (last?.type === type) return [...parts.slice(0, -1), { type, text: last.text + delta }];
  return [...parts, { type, text: delta }];
}

function pathTo(tree: readonly ChatMessage[], headId: string | null): ChatMessage[] {
  const byId = new Map(tree.map((message) => [message.id, message]));
  const path: ChatMessage[] = [];
  for (let at = headId === null ? undefined : byId.get(headId); at; at = at.parentId === null ? undefined : byId.get(at.parentId)) path.push(at);
  return path.reverse();
}

const textOf = (message: ChatMessage) => message.parts.map((part) => (part.type === 'text' ? part.text : '')).join('');

const EMPTY: SavedConversation = { tree: [], headId: null, tools: [] };
/** 번호는 이어서 센다. 줄 선 메시지도 번호를 쓰므로 개수로는 알 수 없다 */
const lastNumber = (tree: readonly ChatMessage[]) => Math.max(0, ...tree.map((message) => Number(/-(\d+)$/.exec(message.id)?.[1] ?? 0)));

/** saved로 약속을 주면 그동안은 빈 대화이고, 오면 채운다 */
export function createConversation(port: AgentPort, given: SavedConversation | Promise<SavedConversation> = EMPTY): Conversation {
  const later = given instanceof Promise ? given : null;
  const saved = given instanceof Promise ? EMPTY : given;
  let state: ConversationState = { ...saved, phase: 'idle', loading: later !== null, messages: pathTo(saved.tree, saved.headId), approval: null, queue: [] };
  let run: Run | undefined;
  let answer: ((allowed: boolean) => void) | undefined;
  /** 이 실행이 완전히 닫히면 줄 선 메시지를 보낸다 */
  let sendNextAfter: Run | undefined;
  /** 에이전트가 마지막으로 답한 자리 */
  let agentHead = saved.headId;
  let nextId = lastNumber(saved.tree);
  const listeners = new Set<() => void>();

  const update = (patch: Partial<ConversationState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const show = (tree: readonly ChatMessage[], headId: string) => ({ tree, headId, messages: pathTo(tree, headId) });
  // 실행 중에는 갈래를 옮길 수 없으므로 답변은 늘 두 목록의 마지막이다
  const updateReply = (change: (reply: ChatMessage) => ChatMessage) => {
    const reply = change(state.messages.at(-1)!);
    return { messages: [...state.messages.slice(0, -1), reply], tree: [...state.tree.slice(0, -1), reply] };
  };
  const updateTool = (callId: string, patch: Partial<ToolRecord>) =>
    state.tools.map((tool) => (tool.callId === callId ? { ...tool, ...patch } : tool));

  // 불러오지 못하면 loading이 풀리지 않는다. 빈 대화로 알고 이어 쓰면 옛 대화와 섞인다
  void later?.then(
    (loaded) => {
      nextId = lastNumber(loaded.tree);
      agentHead = loaded.headId;
      update({ ...loaded, loading: false, messages: pathTo(loaded.tree, loaded.headId) });
    },
    () => {},
  );

  const settleApproval = (allowed: boolean) => {
    const settle = answer;
    if (!settle) return;
    answer = undefined;
    update({ approval: null, phase: run ? 'running' : 'idle' });
    settle(allowed);
  };

  const finish = (end: NonNullable<ChatMessage['end']>, error?: string) => {
    if (end === 'done') sendNextAfter = run;
    run = undefined;
    settleApproval(false);
    update({
      phase: 'idle',
      ...updateReply((reply) => ({ ...reply, end, error })),
      // 결과를 받지 못한 도구가 계속 도는 것처럼 보이지 않게 한다
      tools: state.tools.map((tool) => (tool.status === 'running' ? { ...tool, status: 'failed' } : tool)),
    });
  };

  const apply = (event: AgentUiEvent) => {
    switch (event.type) {
      case 'text':
      case 'reasoning':
        return update(updateReply((reply) => ({ ...reply, parts: appendDelta(reply.parts, event.type, event.delta) })));
      case 'tool_call':
        return update({
          tools: [...state.tools, { callId: event.callId, name: event.name, input: event.input, status: 'running' }],
          ...updateReply((reply) => ({ ...reply, parts: [...reply.parts, { type: 'tool', callId: event.callId }] })),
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

  /** 시작조차 못 해도 보낸 글이 사라지지 않도록 실패한 답변으로 남긴다 */
  const start: AgentPort['run'] = (prompt, context) => {
    try {
      return port.run(prompt, context);
    } catch (error) {
      return { cancel: () => {}, events: { [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(error) }) } };
    }
  };

  /** question에 답을 받는다. 이미 있는 질문이면 답만 새 갈래로 붙는다 */
  const answerTo = async (question: ChatMessage): Promise<boolean> => {
    const replyId = `assistant-${(nextId += 1)}`;
    const reply: ChatMessage = { id: replyId, parentId: question.id, role: 'assistant', parts: [] };
    const rewound = question.parentId !== agentHead;
    const current = start(textOf(question), {
      attachments: question.attachments ?? [],
      quote: question.quote,
      extra: question.extra,
      questionId: question.id,
      replyId,
      history: pathTo(state.tree, question.parentId),
      rewound,
    });
    run = current;
    agentHead = replyId;
    const tree = state.tree.includes(question) ? state.tree : [...state.tree, question];
    update({ phase: 'running', ...show([...tree, reply], replyId) });
    try {
      for await (const event of current.events) {
        // 취소한 뒤 늦게 온 이벤트가 다음 답변에 섞이지 않게 한다
        if (run !== current) break;
        apply(event);
        // done이나 error로 끝났으면 통로가 닫히기를 기다리지 않는다
        if (run !== current) break;
      }
      if (run === current) finish('done');
    } catch (error) {
      if (run === current) finish('failed', error instanceof Error ? error.message : String(error));
    }
    // 앞 실행이 닫힌 다음에 보내야 agent-runtime이 '이미 실행 중'이라며 거절하지 않는다
    if (sendNextAfter === current) {
      sendNextAfter = undefined;
      const [next, ...queue] = state.queue;
      if (next && !run) {
        update({ queue });
        void ask(state.headId, next);
      }
    }
    return true;
  };

  const ask = async (parentId: string | null, { text, attachments, quote, extra }: Draft): Promise<boolean> => {
    const prompt = text.trim();
    if ((!prompt && !attachments?.length) || run || state.loading) return false;
    return answerTo({ id: `user-${(nextId += 1)}`, parentId, role: 'user', parts: prompt ? [{ type: 'text', text: prompt }] : [], attachments, quote, ...(extra !== undefined && { extra }) });
  };
  const findQuestion = (id: string) => state.tree.find((message) => message.id === id && message.role === 'user');

  const cancel = () => {
    const current = run;
    if (!current) return;
    finish('cancelled');
    current.cancel();
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    send: (draft) => ask(state.headId, typeof draft === 'string' ? { text: draft } : draft),
    submit(draft) {
      if (!run) return void ask(state.headId, draft);
      if (draft.text.trim() || draft.attachments?.length) update({ queue: [...state.queue, { ...draft, id: `queued-${(nextId += 1)}` }] });
    },
    async regenerate(id) {
      const question = findQuestion(id);
      return question && !run ? answerTo(question) : false;
    },
    async edit(id, draft) {
      const question = findQuestion(id);
      return question ? ask(question.parentId, { extra: question.extra, ...draft }) : false;
    },
    showBranch(id) {
      if (run || !state.tree.some((message) => message.id === id)) return false;
      update(show(state.tree, id));
      return true;
    },

    sendQueuedNow(id) {
      const target = state.queue.find((item) => item.id === id);
      if (!target) return;
      const rest = state.queue.filter((item) => item !== target);
      if (run && port.steer) {
        const current = run;
        const part: MessagePart = { type: 'addition', id, text: target.text };
        update({ queue: rest, ...updateReply((reply) => ({ ...reply, parts: [...reply.parts, part] })) });
        void Promise.resolve(port.steer(target)).catch(() => {
          // 그사이 일이 끝났으면 다음 메시지로 보내게 줄에 남긴다
          if (run === current) update(updateReply((reply) => ({ ...reply, parts: reply.parts.filter((each) => each !== part) })));
          update({ queue: [target, ...state.queue] });
        });
      } else if (run) {
        update({ queue: [target, ...rest] });
        sendNextAfter = run;
        cancel();
      } else {
        update({ queue: rest });
        void ask(state.headId, target);
      }
    },
    removeQueued: (id) => update({ queue: state.queue.filter((item) => item.id !== id) }),

    cancel,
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
