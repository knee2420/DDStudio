import { Addition, Answer, Ask, MarkAnswer, Progress, TaskId, TaskRequest } from 'contracts';
import { z } from 'zod';
import { defineNotice, defineRequest } from '../../ipc/common/ipc';

// 화면과 agent 본체가 주고받는 것

/** 이 부탁 앞에 오간 말. 사람이 보고 있는 갈래만 담는다. 다시 만들기나 고쳐 보내기를 하면 그만큼 되돌아간다 */
export const HistoryMessage = z.object({ role: z.enum(['user', 'assistant']), text: z.string() });
export type HistoryMessage = z.infer<typeof HistoryMessage>;

/** 먼저 `workbench.agent.begin`으로 적어 둔 일만 맡긴다 */
export const InvokeAgent = defineRequest('agent.invoke', { request: TaskRequest, history: z.array(HistoryMessage).default([]) }, { accepted: z.boolean() });
export const CancelAgent = defineRequest('agent.cancel', { taskId: TaskId });
/** 하던 도구 하나를 마친 뒤에 에이전트가 받는다 */
export const AddMessage = defineRequest('agent.addMessage', { taskId: TaskId, addition: Addition });
export const AnswerMark = defineRequest('agent.view.answerMark', { taskId: TaskId, answer: MarkAnswer });
/** 짧은 말만 담는다. 고치기와 짚기는 workbench 본체가 따로 보낸다. 마지막은 done, stopped, failed 가운데 꼭 하나다 */
export const AgentProgressed = defineNotice('agent.handleProgress', { progress: Progress });
/** workbench 본체를 거치지 않는 일에만. 한도를 넘었을 때, 에이전트가 가진 웹 검색을 쓸 때 */
export const RequestApproval = defineRequest('agent.requestApproval', { ask: Ask }, { answer: Answer });
