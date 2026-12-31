import { Evaluation, RunRecord, TaskId, type Activity, type AgentId, type CallId } from 'contracts';
import type { Event } from '../../../../base/common/event';
import type { IObservable } from '../../../../base/common/observable';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { defineRequest } from '../../../../platform/ipc/common/ipc';

/** 지난 일이나 하는 일의 진행. 할 일, 보조, 쓴 만큼 */
export const GetRun = defineRequest('workbench.agent.getRun', { taskId: TaskId }, { run: RunRecord });
/** 처음부터 지금까지의 평가. 평가하지 않은 일이면 없음 */
export const GetEvaluation = defineRequest('workbench.agent.getEvaluation', { taskId: TaskId }, { evaluation: Evaluation.nullable() });

/** 맡기는 쪽이 스스로 부르는 것. 모델에게는 보이지 않고, 모델이 한 일로 세지 않는다 */
export const ADAPTER_COMMANDS: ReadonlySet<string> = new Set(['agent.finish', 'workspace.readRules', 'task.read']);

/** 보조의 번호는 맡긴 줄에서 나온다. 그 줄 아래에 보조가 한 일을 모아 보인다 */
export const agentOfCall = (callId: CallId): AgentId => `agent_${callId}`;

/** 화면이 아는 일 하나 */
export interface TaskView {
  /** 줄마다 마지막 모습. 먼저 시작한 것이 앞 */
  activities: readonly Activity[];
  run: RunRecord | null;
  evaluation: Evaluation | null;
}
/** 한 일 한 줄. 이 줄이나 바로 아래 줄이 바뀔 때만 새것이 된다 */
export interface TaskRow {
  activity: Activity | null;
  /** 이 줄 아래에서 한 일. 보조를 부른 줄이면 보조가 한 일 */
  children: readonly Activity[];
}
export const ITaskViewService = createServiceIdentifier<ITaskViewService>('taskViewService');
/** 본체가 보내는 소식을 일마다 모은다. 대화, 현황판, 할 일 목록이 함께 본다 */
export interface ITaskViewService {
  /** 본체가 한 일의 소식 하나. 같은 줄이면 여러 번 온다 */
  readonly onDidAct: Event<Activity>;
  /** 그 줄이 어느 일의 것인지 */
  taskOf(callId: CallId): TaskId | null;
  viewOf(taskId: TaskId): IObservable<TaskView>;
  /** 줄 하나만 듣는다. 줄이 수백 개여도 다른 줄의 소식으로는 다시 그리지 않는다 */
  rowOf(callId: CallId): IObservable<TaskRow>;
  /** 지난 일을 다시 연다. 이미 받았으면 그대로 */
  load(taskId: TaskId): Promise<TaskView>;
}
