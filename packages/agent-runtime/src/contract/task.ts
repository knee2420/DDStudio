export interface TokenUsage {
  input: number;
  output: number;
  cached?: number;
  reasoning?: number;
}

export type TaskLifecycleState =
  | 'queued'
  | 'running'
  | 'waiting_approval'
  | 'waiting_interaction'
  | 'paused'
  | 'stopped'
  | 'cancelled'
  | 'done'
  | 'failed'
  | 'cut';

export type SessionConflictPolicy = 'reject' | 'queue' | 'steer';

export interface SteerMessage {
  id: string;
  text: string;
  when: 'now' | 'after';
  at: number;
}

export interface TaskLimits {
  minutes?: number;
  rounds?: number;
  costUsd?: number | null;
  maxTokens?: number | null;
}

export interface TaskUsage {
  elapsedMs: number;
  rounds: number;
  costUsd: number;
  tokens: TokenUsage;
}
