import { JobInfo, JobId } from 'contracts';
import { z } from 'zod';
import { registerAgentTool } from '../../../../../platform/agentTasks/common/agentTool';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { IJobHostService } from '../../../../../platform/jobs/common/jobs';

registerAgentTool({
  id: 'job.control',
  title: '맡긴 일 다루기',
  description: '뒤에서 도는 일에서 볼 필요 없는 쪽을 건너뛰거나, 급한 쪽을 먼저 하거나, 일을 멈춘다. 이 일에서 맡긴 것만 다룰 수 있다',
  input: { jobId: JobId, action: z.enum(['skip', 'first', 'stop']), pages: z.array(z.int().positive()).nullable().default(null) },
  output: { job: JobInfo },
  access: 'record',
  say: { doing: '맡긴 일 다루는 중', done: (_, { action, pages }) => `${pages ? `${pages.length === 1 ? pages[0] : `${pages[0]}쪽 외 ${pages.length - 1}`}쪽 ` : '맡긴 일 '}${{ skip: '건너뜀', first: '먼저 하게 함', stop: '멈춤' }[action]}` },
  async run(accessor, { jobId, action, pages }, call) {
    if (!call.state.run.jobIds.includes(jobId)) throw new AppError('not_found', '이 일에서 맡긴 것이 아닙니다');
    return { job: await accessor.get(IJobHostService).control(jobId, action, pages) };
  },
});
