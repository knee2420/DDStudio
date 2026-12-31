import type { z } from 'zod';
import type { ContextPack, HistoryTurn } from './context';
import type { OnExchange } from './trace';
import type { SteerMessage, TaskLifecycleState, TokenUsage } from './task';

export type { TokenUsage };

export type AgentErrorCode =
  | 'cancelled'
  | 'stopped'
  /** 같은 세션이 이미 실행 중 */
  | 'busy'
  | 'unknown_provider'
  | 'provider_failed'
  | 'quota_exceeded'
  | 'rate_limited'
  | 'auth_failed'
  | 'timeout';

/** 에이전트가 실행되며 내보내는 것. 마지막은 항상 done 또는 error 하나다. */
export type AgentEvent =
  | { type: 'text'; delta: string }
  | { type: 'thought'; delta: string }
  | { type: 'tool_call'; callId: string; name: string; input: unknown }
  | { type: 'tool_result'; callId: string; name: string; result: ToolResult }
  /** 모델을 한 번 부를 때마다 쓴 양. 그렇게 나눠 주지 않는 에이전트는 부탁 하나의 합계를 한 번 알리고 `wholeTurn`을 단다 */
  | { type: 'usage'; usage: TokenUsage; cost?: number; model?: string; wholeTurn?: true }
  | { type: 'status'; state: TaskLifecycleState; detail?: string }
  | { type: 'interaction'; requestId: string; kind: string; payload: unknown }
  | { type: 'interaction_result'; requestId: string; kind: string; response: unknown }
  | { type: 'done' }
  | { type: 'error'; code: AgentErrorCode; message: string };

/** 모델이 눈으로 볼 그림 */
export interface ToolImage {
  mimeType: string;
  /** base64 */
  data: string;
}
export type ToolResult = { ok: true; output: unknown; images?: readonly ToolImage[] } | { ok: false; error: string };

export interface ToolDefinition<Input extends z.ZodObject = z.ZodObject> {
  name: string;
  /** 모델이 읽는 설명 */
  description: string;
  input: Input;
  /** 모델에게 보일 입력 모양(JSON Schema). 입력을 다른 곳에서 검사하는 도구만 적는다. 없으면 `input`에서 만든다 */
  inputSchema?: Readonly<Record<string, unknown>>;
  /** write는 파일·외부 상태를 바꾼다. 실행하기 전에 항상 승인을 받는다 */
  effect: 'read' | 'write';
  /** 도구 출처 (로컬 내장 vs MCP 서버 등) */
  source?: string;
  /** 단일 호출 제한 시간 (ms) */
  timeoutMs?: number;
  run(input: z.output<Input>, context: { signal: AbortSignal }): unknown;
}

/** 입력 검증과 승인을 이미 묶은 도구. provider는 이것만 부른다. 던지지 않는다. */
export interface BoundTool {
  name: string;
  description: string;
  input: z.ZodObject;
  inputSchema?: Readonly<Record<string, unknown>>;
  effect?: 'read' | 'write';
  source?: string;
  call(input: unknown): Promise<ToolResult>;
}

export interface ProviderRequest {
  sessionId: string;
  prompt: string;
  /** 앞에 오간 말. 오래된 것이 앞. 주면 이 실행은 이것만 기억한다. 주지 않으면 provider가 세션별로 기억한 것을 쓴다 */
  history?: readonly HistoryTurn[];
  tools: readonly BoundTool[];
  signal: AbortSignal;
  /** 실행 단위 모델 오버라이드 (Hot-switch) */
  model?: string;
  /** 추론 강도 오버라이드 (예: minimal, low, medium, high, xhigh) */
  reasoningEffort?: string;
  /** 프로파일·컨텍스트가 조립한 시스템 지시문 */
  instruction?: string;
  /** 단일 실행 모델 호출 횟수 상한 */
  maxModelCalls?: number;
  /** 조립된 컨텍스트 팩 */
  contextPack?: ContextPack;
  /** 실행 중인 프로파일 ID */
  profileId?: string;
  /** 안전 정지(Graceful stop) 요청 여부 */
  shouldStop?: () => boolean;
  /** 실행 중 주입된 추가 지시(Steer) 꺼내기 */
  takeAdditions?: () => readonly SteerMessage[];
  /** 오간 원문을 볼 때만 준다. 맞게 도는지 살필 때 쓴다 */
  onExchange?: OnExchange;
  /** 확장 인터랙션 요청(Mark, Evidence, Ask 등) */
  requestInteraction?: (kind: string, payload: unknown) => Promise<unknown>;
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
