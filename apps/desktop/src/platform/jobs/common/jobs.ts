import { JobId, JobInfo, TaskId, type AgentId } from 'contracts';
import { z } from 'zod';
import type { Event } from '../../../base/common/event';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import { defineNotice, defineRequest } from '../../ipc/common/ipc';

export const ControlJob = defineRequest('workbench.job.control', { jobId: JobId, action: z.enum(['skip', 'first', 'stop']), pages: z.array(z.int().positive()).nullable().default(null) }, { job: JobInfo });
export const JobChanged = defineNotice('workbench.job.changed', { job: JobInfo, /** 어느 일이 맡겼는지. 사람이 연 자료면 없음 */ taskId: TaskId.nullable().default(null), error: z.string().nullable().default(null) });

/** 누가 맡겼는지. 사람이 연 자료를 뜯는 것처럼 시킨 일이 없으면 null */
export interface JobOwner {
  taskId: TaskId;
  agentId: AgentId;
}
export interface JobContext {
  readonly jobId: JobId;
  readonly signal: AbortSignal;
  progress(done: number, total: number): void;
  /** 에이전트가 정해 줄 것이 있으면. 깨운다 */
  needs(what: JobInfo['needs']): void;
  /** 사람이 건너뛰라고 한 쪽 */
  isSkipped(page: number): boolean;
  /** 사람이 먼저 하라고 한 쪽을 앞에 놓는다 */
  inOrder(pages: readonly number[]): number[];
}
export interface JobKind<P = unknown> {
  kind: string;
  payload: z.ZodType<P>;
  /** 앱이 꺼졌다 켜지면 처음부터 다시 부른다. 두 번 해도 괜찮아야 한다 */
  run(payload: P, context: JobContext): Promise<void>;
}

export const IJobHostService = createServiceIdentifier<IJobHostService>('jobHostService');
/** 뒤에서 오래 도는 일. 앱이 꺼져도 남은 것부터 이어 한다 */
export interface IJobHostService {
  readonly onDidChange: Event<{ job: JobInfo; owner: JobOwner | null; error: string | null }>;
  registerKind<P>(kind: JobKind<P>): void;
  enqueue<P>(kind: JobKind<P>, payload: P, owner?: JobOwner | null): Promise<JobInfo>;
  get(jobId: JobId): Promise<{ job: JobInfo; payload: unknown; error: string | null } | null>;
  /** 끝날 때까지 기다린다. 실패하면 던진다 */
  whenDone(jobId: JobId, signal?: AbortSignal): Promise<JobInfo>;
  control(jobId: JobId, action: 'skip' | 'first' | 'stop', pages: readonly number[] | null): Promise<JobInfo>;
  /** 하던 일을 이어 한다. 기능을 모두 켠 뒤에 한 번 */
  start(): void;
}
