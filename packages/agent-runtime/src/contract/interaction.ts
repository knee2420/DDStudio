import type { z } from 'zod';

export type ApprovalScope = 'once' | 'task' | 'always' | 'deny';

export interface InteractionExtension<
  Kind extends string = string,
  Payload extends z.ZodType = z.ZodType,
  Response extends z.ZodType = z.ZodType,
> {
  readonly kind: Kind;
  readonly title: string;
  readonly description?: string;
  /** true면 사용자 응답이 올 때까지 에이전트 턴이 대기, false면 단방향 알림/아티팩트 발행 */
  readonly blocking: boolean;
  readonly payloadSchema: Payload;
  readonly responseSchema: Response;
}

export interface PendingInteraction {
  requestId: string;
  sessionId: string;
  kind: string;
  title: string;
  blocking: boolean;
  payload: unknown;
  createdAt: number;
}

export type InteractionResponder = (request: PendingInteraction, signal: AbortSignal) => Promise<unknown>;
