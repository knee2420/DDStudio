import { Activity, AgentInfo, Answer, Ask, RunRecord, Target, TaskId, TaskRequest, type AgentId } from 'contracts';
import { z } from 'zod';
import type { Event } from '../../../base/common/event';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import { defineNotice, defineRequest } from '../../ipc/common/ipc';

/** 이것이 끝나야 에이전트에게 맡긴다. 적혀 있지 않은 번호로 온 부탁은 모두 `denied`다 */
export const BeginTask = defineRequest('workbench.agent.begin', { request: TaskRequest }, { /** 사람이 「항상 허용」한 것 */ allowed: z.array(z.string()) }, { feature: 'ai.composer' });
/** 이 뒤로 그 일의 부탁은 받지 않는다 */
export const EndTask = defineRequest('workbench.agent.end', { taskId: TaskId, how: z.enum(['done', 'stopped', 'failed']) });
/** 일이 끝났다. `cut`은 에이전트가 갑자기 사라진 것이라 이어 할 수 있다 */
export const TaskEnded = defineNotice('workbench.agent.ended', { taskId: TaskId, how: z.enum(['done', 'stopped', 'failed', 'cut']) });
export const GetUnfinishedTasks = defineRequest('workbench.agent.getUnfinished', {}, { runs: z.array(RunRecord) });
/** 본체가 정말 한 일의 소식. 에이전트의 말에 맡기지 않는다 */
export const ActivityChanged = defineNotice('workbench.agent.activity', { activity: Activity });
export const GetActivity = defineRequest('workbench.agent.getActivity', { taskId: TaskId, afterSeq: z.number().nullable().default(null) }, { activities: z.array(Activity) });
/** 허락도 물음의 답도 이것 하나로. agent 본체가 직접 물은 것이면 그 물음도 함께 보관한다 */
export const AnswerAsk = defineRequest('workbench.agent.answer', { answer: Answer, ask: Ask.nullable().default(null) });

export const AgentGrant = z.object({
  subject: z.string(),
  askedAt: z.number().nullable(),
});
export type AgentGrant = z.infer<typeof AgentGrant>;
export const ListAgentGrants = defineRequest('workbench.agent.grants.list', {}, { grants: z.array(AgentGrant) });
export const AllowAgentGrant = defineRequest('workbench.agent.grants.allow', { subject: z.string().min(1) }, {});
export const RevokeAgentGrant = defineRequest('workbench.agent.grants.revoke', { subject: z.string() }, {});
export const AgentGrantsChanged = defineNotice('workbench.agent.grants.changed', {});

/** 본체가 아는 시킨 일 하나 */
export const TaskState = z.object({
  run: RunRecord,
  /** 사람이 뺀 자리. 에이전트가 잊어도 막는다 */
  excluded: z.array(Target),
  /** 이 일이 끝날 때까지 허락한 것 */
  granted: z.array(z.string()),
});
export type TaskState = z.infer<typeof TaskState>;

export const ITaskHostService = createServiceIdentifier<ITaskHostService>('taskHostService');
export interface ITaskHostService {
  /** 맡기기로 했다. 에이전트에게는 아직 가지 않았다 */
  readonly onDidBegin: Event<{ taskId: TaskId }>;
  readonly onDidEnd: Event<{ taskId: TaskId; how: 'done' | 'stopped' | 'failed' | 'cut' }>;
  /** 지금 하는 일. 끝났거나 없으면 `denied` */
  requireRunning(taskId: TaskId): TaskState;
  get(taskId: TaskId): Promise<TaskState | null>;
  /** 한 번에 하나씩 고친다 */
  update(taskId: TaskId, change: (state: TaskState) => TaskState): Promise<TaskState>;
  /** 에이전트가 마쳤다고 했다. 화면이 사라졌어도 끝을 적는다. 이미 끝났으면 아무 일도 없다 */
  finish(taskId: TaskId, how: 'done' | 'stopped' | 'failed'): Promise<void>;
  /** 에이전트가 갑자기 사라졌을 때, 하던 일을 모두 「끊김」으로 적는다 */
  cutAll(): Promise<void>;
  /** 일이 끝나거나 멈추면 켜진다 */
  signalOf(taskId: TaskId): AbortSignal;
}
export const agentOf = (state: TaskState, agentId: AgentId): AgentInfo | undefined => state.run.agents.find((agent) => agent.agentId === agentId);

export const IActivityHostService = createServiceIdentifier<IActivityHostService>('activityHostService');
export interface IActivityHostService {
  /** 같은 callId면 그 줄을 고친다. 차례와 시각은 여기서 매긴다 */
  publish(activity: Omit<Activity, 'seq' | 'at'>): Promise<void>;
  list(taskId: TaskId): Promise<Activity[]>;
}

export const IApprovalHostService = createServiceIdentifier<IApprovalHostService>('approvalHostService');
export interface IApprovalHostService {
  /** 답을 기다린다. 화면에 보이는 것은 부른 쪽이 `Activity`에 실어 보낸다 */
  waitFor(ask: Ask, subject: string | null, signal: AbortSignal): Promise<Answer>;
  /** 이미 허락한 것인지. 이번 일이나, 늘 */
  isGranted(taskId: TaskId, subject: string): Promise<boolean>;
  alwaysGranted(): Promise<string[]>;
  listAlways(): Promise<AgentGrant[]>;
  grantAlways(subject: string): Promise<void>;
  /** 「항상 허용」을 거둔다. 하고 있는 일에서도 바로 다시 묻는다 */
  revoke(subject: string): Promise<void>;
}
/** 허락을 물을 때의 답 */
export const GRANT = { once: 'once', task: 'task', always: 'always', deny: 'deny' } as const;
