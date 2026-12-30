import type { AgentId, AgentInfo, TaskId } from 'contracts';
import type { Event } from '../../../base/common/event';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';

/** 대화에서 맡은 일 하나 */
export const AGENT_RUN = 'agent.run';
/** 그 일이 부른 보조 하나 */
export const AGENT_HELPER = 'agent.helper';

/** 왜 자리를 내놓는지. question이면 사람의 답을 기다리는 것으로 보인다 */
export type RestReason = { question: string } | { doing: string };
export type RunEnd = 'done' | 'stopped' | 'failed' | 'cut';

export const IAgentRunHostService = createServiceIdentifier<IAgentRunHostService>('agentRunHostService');
/**
 * 에이전트의 차례와 멈춤. 다른 뒤의 일과 한 엔진에서 자리를 나눈다.
 * 무엇을 해도 되는지는 `ITaskHostService`가 정하고, 여기서는 언제 하는지만 정한다
 */
export interface IAgentRunHostService {
  /** 「작업」에서 멈추라고 했다. 아직 멈추지는 않았다 */
  readonly onDidRequestStop: Event<{ taskId: TaskId; agentId: AgentId }>;
  /** 맨 위 에이전트의 차례가 올 때까지 기다린다. 멈추면 `cancelled` */
  begin(taskId: TaskId, options: { runId: string; signal: AbortSignal; onQueued: () => void }): Promise<void>;
  /** 에이전트가 제 일을 마쳤다고 했다. 지금 도는 그 일일 때만 true */
  isCurrent(taskId: TaskId, runId: string): boolean;
  /** 맨 위 에이전트의 답이나 실패한 까닭. 끝나면 「작업」의 줄에 남는다 */
  setResult(taskId: TaskId, runId: string, text: string): void;
  /** 보조를 불렀다. 아직 시작하지 않아도 보인다 */
  addHelper(taskId: TaskId, helper: AgentInfo, goal: string): Promise<void>;
  /** 보조의 차례를 기다린다. 그동안 맡긴 쪽은 자리를 내놓는다 */
  beginHelper(taskId: TaskId, agentId: AgentId): Promise<void>;
  /** 보조가 끝났다. 맡긴 쪽이 다시 자리를 잡은 뒤에 돌아온다 */
  endHelper(taskId: TaskId, agentId: AgentId, how: RunEnd, summary: string): Promise<void>;
  /** 자리를 내놓고 기다린다. 자리를 다시 잡은 뒤에 돌아온다 */
  rest<T>(taskId: TaskId, agentId: AgentId, reason: RestReason, work: () => Promise<T>): Promise<T>;
  /** `rest`를 둘로 나눈 것. 다른 프로세스에서 기다릴 때 쓴다 */
  leave(taskId: TaskId, agentId: AgentId, reason: RestReason): string;
  comeBack(token: string): Promise<void>;
  /** 지금 하는 일을 사람에게 보인다 */
  report(taskId: TaskId, agentId: AgentId, doing: string): void;
}
