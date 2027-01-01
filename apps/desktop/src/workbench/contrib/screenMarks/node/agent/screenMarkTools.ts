import { MarkAnswer, MarkId, ScreenMark } from 'contracts';
import { z } from 'zod';
import { registerAgentTool } from '../../../../../platform/agentTasks/common/agentTool';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { requireSource } from '../../../sources/common/agent/sourceAccess';
import { IScreenMarkHost } from '../screenMarkHost';

registerAgentTool({
  id: 'document.mark',
  title: '문서와 원문 위에 짚기',
  description: '훑는 곳, 바꿀 곳, 애매한 곳, 근거 같은 것을 화면에 바로 짚는다. 말로 설명하기 전에 먼저 짚는다. 사람을 기다리지 않으며, 그사이 사람이 뺀 것과 한마디는 answers로 온다. 마크를 남기려면 marks.add를 쓴다',
  input: { marks: z.array(ScreenMark.omit({ taskId: true, agentId: true })).max(500), remove: z.array(MarkId).default([]) },
  output: { answers: z.array(MarkAnswer) },
  access: 'read',
  quiet: true,
  say: { doing: '짚는 중', done: '짚음' },
  async run(accessor, { marks, remove }, call) {
    for (const { target } of marks) {
      if (target.sourceId !== null) await requireSource(accessor, call, target);
      else if (target.uri !== null) call.scope.requireRead(target.uri);
      else throw new AppError('invalid', '어디에 짚을지 없습니다');
    }
    return { answers: accessor.get(IScreenMarkHost).show(call.taskId, marks.map((mark) => ({ ...mark, taskId: call.taskId, agentId: call.agentId })), remove) };
  },
});
