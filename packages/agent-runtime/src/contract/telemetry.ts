import type { TaskLifecycleState } from './task';
import type { TokenUsage } from './types';

/** packages/telemetry 같은 외부 관측 패키지를 결합 없이 연결하기 위한 경량 관찰 포트 */
export interface RuntimeObserver {
  onRunStart?(info: { sessionId: string; providerId: string; model?: string; profileId?: string }): void;
  onRunEnd?(info: { sessionId: string; providerId: string; state: TaskLifecycleState; durationMs: number }): void;
  onToolCall?(info: { sessionId: string; callId: string; name: string; ok: boolean; durationMs: number }): void;
  onUsage?(info: { sessionId: string; model?: string; usage: TokenUsage; costUsd?: number }): void;
  onStep?(info: { sessionId: string; step: string; durationMs: number; attributes?: Record<string, unknown> }): void;
}
