import type { z } from 'zod';

export type AgentErrorCode =
  | 'cancelled'
  /** 같은 세션이 이미 실행 중 */
  | 'busy'
  | 'unknown_provider'
  | 'provider_failed';

/** 에이전트가 실행되며 내보내는 것. 마지막은 항상 done 또는 error 하나다. */
export type AgentEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool_call'; callId: string; name: string; input: unknown }
  | { type: 'tool_result'; callId: string; name: string; result: ToolResult }
  | { type: 'done' }
  | { type: 'error'; code: AgentErrorCode; message: string };

export type ToolResult = { ok: true; output: unknown } | { ok: false; error: string };

export interface ToolDefinition<Input extends z.ZodObject = z.ZodObject> {
  name: string;
  /** 모델이 읽는 설명 */
  description: string;
  input: Input;
  /** write는 파일·외부 상태를 바꾼다. 실행하기 전에 항상 승인을 받는다 */
  effect: 'read' | 'write';
  run(input: z.output<Input>, context: { signal: AbortSignal }): unknown;
}

/** 입력 검증과 승인을 이미 묶은 도구. provider는 이것만 부른다. 던지지 않는다. */
export interface BoundTool {
  name: string;
  description: string;
  input: z.ZodObject;
  call(input: unknown): Promise<ToolResult>;
}

export interface ProviderRequest {
  sessionId: string;
  prompt: string;
  tools: readonly BoundTool[];
  signal: AbortSignal;
}

/** done과 error는 core가 붙이므로 provider는 내지 않는다. 실패하면 그냥 던진다. */
export type ProviderEvent = Exclude<AgentEvent, { type: 'done' | 'error' }>;

export interface AgentProvider {
  readonly id: string;
  run(request: ProviderRequest): AsyncIterable<ProviderEvent>;
}

export interface ApprovalRequest {
  sessionId: string;
  toolName: string;
  input: unknown;
  signal: AbortSignal;
}
export type Approve = (request: ApprovalRequest) => Promise<boolean>;
