/** 앱이 에이전트 실행을 잇는 자리. agent-runtime의 이벤트와 같은 모양이라 그대로 넘기면 된다. */
export type AgentUiEvent =
  | { type: 'text'; delta: string }
  /** 답하기 전의 생각. 보내지 않는 에이전트도 있다 */
  | { type: 'reasoning'; delta: string }
  | { type: 'tool_call'; callId: string; name: string; input: unknown }
  | { type: 'tool_result'; callId: string; name: string; result: { ok: true; output: unknown } | { ok: false; error: string } }
  | { type: 'done' }
  | { type: 'error'; code: string; message: string };

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  /** 파일 내용을 담은 data: 주소 */
  dataUrl: string;
}

/** 이전 메시지에서 끌어온 글 */
export interface Quote {
  messageId: string;
  text: string;
}

export interface Draft {
  text: string;
  attachments?: readonly ChatAttachment[];
  quote?: Quote;
  /** 앱이 붙인 것. 이 패키지는 보지 않고 메시지와 함께 들고 다닌다 */
  extra?: unknown;
}

export interface RunContext {
  /** 답할 메시지와 만들고 있는 답변의 번호 */
  questionId: string;
  replyId: string;
  attachments: readonly ChatAttachment[];
  quote?: Quote;
  extra?: unknown;
  /** 이 요청 앞에 보이는 메시지들 */
  history: readonly ChatMessage[];
  /**
   * 에이전트가 마지막으로 본 대화와 history가 다르면 true.
   * 다시 만들기, 고쳐 보내기, 다른 답변으로 옮긴 뒤 보내기에서 생긴다. 에이전트의 기억을 history에 맞춰 되돌려야 한다.
   */
  rewound: boolean;
}

export interface AgentPort {
  run(prompt: string, context: RunContext): { events: AsyncIterable<AgentUiEvent>; cancel(): void };
  /**
   * 하고 있는 일을 멈추지 않고 말을 전한다. 있으면 「지금 보내기」가 멈추는 대신 이것을 쓴다.
   * 실패하면 그 말은 줄로 돌아간다
   */
  steer?(draft: Draft): Promise<void>;
}

export interface ToolRecord {
  callId: string;
  name: string;
  input: unknown;
  status: 'running' | 'done' | 'failed';
  output?: unknown;
  error?: string;
}

export type MessagePart = { type: 'text'; text: string } | { type: 'reasoning'; text: string } | { type: 'tool'; callId: string }
  /** 일하는 중에 전한 말 */
  | { type: 'addition'; id: string; text: string };

export interface ChatMessage {
  id: string;
  /** 바로 앞 메시지. 앞이 같은 메시지가 여럿이면 서로 갈래다 */
  parentId: string | null;
  role: 'user' | 'assistant';
  parts: readonly MessagePart[];
  attachments?: readonly ChatAttachment[];
  quote?: Quote;
  extra?: unknown;
  /** 문구가 아니라 코드. 화면이 문구를 고른다 */
  end?: 'done' | 'cancelled' | 'failed';
  error?: string;
}

export interface PendingApproval {
  toolName: string;
  input: unknown;
}

export interface QueuedDraft extends Draft {
  id: string;
}

export type Phase = 'idle' | 'running' | 'awaiting-approval';

/** 저장했다가 다시 열 때 필요한 것 */
export interface SavedConversation {
  /** 보이지 않는 갈래까지 모두. 앞 메시지가 먼저 온다 */
  tree: readonly ChatMessage[];
  headId: string | null;
  /** 호출한 순서대로 */
  tools: readonly ToolRecord[];
}

export interface ConversationState extends SavedConversation {
  phase: Phase;
  /** 저장해 둔 대화를 불러오는 중. 아직 보낼 수 없다 */
  loading: boolean;
  /** 지금 보이는 갈래 */
  messages: readonly ChatMessage[];
  approval: PendingApproval | null;
  /** 실행 중에 보내서 차례를 기다리는 메시지 */
  queue: readonly QueuedDraft[];
}
