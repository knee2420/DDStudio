import { AgentId, AgentInfo, Brief, type TaskId } from 'contracts';
import { z } from 'zod';
import { agentOf, ITaskHostService } from '../../../../../platform/agentTasks/common/agentTasks';
import { registerAgentTool } from '../../../../../platform/agentTasks/common/agentTool';
import { IAgentRunHostService } from '../../../../../platform/agentRuns/common/agentRuns';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { agentOfCall } from '../../../../services/tasks/common/tasks';

const MAX_WORKING = 5;
const isWorking = ({ status }: AgentInfo) => status === 'working' || status === 'waiting';

registerAgentTool({
  id: 'agent.spawn',
  title: '보조에게 맡기기',
  feature: 'ai.parallel',
  description: `따로 읽고 결론만 받아도 되는 일을 맡긴다. 보조는 앞의 이야기를 모르니 brief에 모두 적는다. 돌려받은 agentId로 보조를 돌리고, 끝나면 agent.finish로 알린다. 보조는 문서를 고치지 못하고 다른 보조를 부르지 못한다. 한 번에 ${MAX_WORKING}명까지`,
  input: { name: z.string().min(1), kind: z.string().default('general'), brief: Brief },
  output: { agent: AgentInfo },
  access: 'read',
  say: { doing: ({ name, brief }) => `${name} · ${brief.goal.slice(0, 60)}`, done: ({ agent }, { brief }) => `${agent.name} · ${brief.goal.slice(0, 60)}` },
  async run(accessor, { name, kind, brief }, call) {
    if (agentOf(call.state, call.agentId)?.parentId !== null) throw new AppError('denied', '보조는 다른 보조를 부를 수 없습니다');
    const { limits } = call.state.run.request;
    if (brief.limits.minutes > limits.minutes || brief.limits.rounds > limits.rounds || (limits.cost !== null && (brief.limits.cost ?? Infinity) > limits.cost)) throw new AppError('invalid', '맡긴 쪽의 한도보다 클 수 없습니다', { hint: `시간 ${limits.minutes}분, 반복 ${limits.rounds}번 안에서 나눠 주세요` });
    for (const target of brief.look) if (target.uri !== null) call.scope.requireRead(target.uri);
    const agent: AgentInfo = { agentId: agentOfCall(call.callId), parentId: call.agentId, name, kind, status: 'working' };
    await accessor.get(ITaskHostService).update(call.taskId, (state) => {
      const helpers = state.run.agents.filter((each) => each.parentId !== null);
      if (helpers.filter(isWorking).length >= MAX_WORKING) throw new AppError('conflict', `보조는 한 번에 ${MAX_WORKING}명까지입니다`, { retryable: true, hint: '하나가 끝난 뒤에 맡기세요' });
      if (helpers.some((each) => each.name === name && isWorking(each))) throw new AppError('conflict', `같은 이름의 보조가 있습니다: ${name}`);
      return { ...state, run: { ...state.run, agents: [...state.run.agents, agent] } };
    });
    await accessor.get(IAgentRunHostService).addHelper(call.taskId, agent, brief.goal);
    return { agent };
  },
});

async function setStatus(tasks: ITaskHostService, taskId: TaskId, agentId: AgentId, status: AgentInfo['status']): Promise<AgentInfo> {
  const { run } = await tasks.update(taskId, (state) => {
    if (agentOf(state, agentId)?.parentId == null) throw new AppError('not_found', '없는 보조입니다');
    return { ...state, run: { ...state.run, agents: state.run.agents.map((agent) => (agent.agentId === agentId ? { ...agent, status } : agent)) } };
  });
  return run.agents.find((agent) => agent.agentId === agentId)!;
}

registerAgentTool({
  id: 'agent.finish',
  title: '보조가 끝났다고 알리기',
  description: '보조가 결론을 돌려주었거나 멈췄을 때 맡긴 쪽이 부른다. 한 줄 결론은 사람에게도 보인다',
  input: { agentId: AgentId, status: z.enum(['done', 'stopped', 'failed']), summary: z.string() },
  output: { agent: AgentInfo },
  access: 'record',
  say: { doing: '보조의 결론 받는 중', done: ({ agent }, { status, summary }) => `${agent.name} · ${{ done: '다 함', stopped: '멈춤', failed: '못 함' }[status]}${summary ? ` · ${summary.slice(0, 80)}` : ''}` },
  async run(accessor, { agentId, status, summary }, call) {
    const runs = accessor.get(IAgentRunHostService);
    const agent = await setStatus(accessor.get(ITaskHostService), call.taskId, agentId, status);
    await runs.endHelper(call.taskId, agentId, status, summary);
    return { agent };
  },
});
