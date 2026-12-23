/** 앱이 에이전트 실행을 잇는 자리. agent-runtime의 이벤트와 같은 모양이라 그대로 넘기면 된다. */
export type AgentUiEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool_call'; callId: string; name: string; input: unknown }
  | { type: 'tool_result'; callId: string; name: string; result: { ok: true; output: unknown } | { ok: false; error: string } }
  | { type: 'done' }
  | { type: 'error'; code: string; message: string };

export interface AgentPort {
  run(prompt: string): { events: AsyncIterable<AgentUiEvent>; cancel(): void };
}

export interface ToolRecord {
  callId: string;
  name: string;
  input: unknown;
  status: 'running' | 'done' | 'failed';
  output?: unknown;
  error?: string;
}

export type MessagePart = { type: 'text'; text: string } | { type: 'tool'; callId: string };

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  parts: readonly MessagePart[];
  /** 문구가 아니라 코드. 화면이 문구를 고른다 */
  end?: 'done' | 'cancelled' | 'failed';
  error?: string;
}

export interface PendingApproval {
  toolName: string;
  input: unknown;
}

export interface ConversationState {
  phase: 'idle' | 'running' | 'awaiting-approval';
  messages: readonly ChatMessage[];
  /** 호출한 순서대로 */
  tools: readonly ToolRecord[];
  approval: PendingApproval | null;
}
