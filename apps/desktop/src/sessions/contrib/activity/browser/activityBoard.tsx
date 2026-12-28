import type { JobInfo, TaskId } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { useObservable } from '../../../../base/browser/useObservable';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../../../workbench/browser/icons';
import { StatusIcon } from '../../../browser/activityRow';
import { ITaskViewService } from '../../../services/tasks/common/tasks';
import { ControlBackgroundJob, jobLabel, ToggleFollow } from '../common/activity';
import { IFollowService } from './followService';
import { IJobTracker } from './jobTracker';

const isRunning = ({ status }: { status: string }) => status === 'running' || status === 'retrying' || status === 'asking';

/** 지금 누가 무엇을 하는지 한눈에. 일하는 동안만 보인다 */
export function ActivityBoard({ taskId, running }: { taskId: TaskId; running: boolean }) {
  const { activities, run } = useObservable(useService(ITaskViewService).viewOf(taskId));
  const jobs = useObservable(useService(IJobTracker).runningOf(taskId));
  const following = useObservable(useService(IFollowService).on);
  const commands = useService(ICommandService);
  if (!running) return null;
  const helpers = run?.agents.filter((agent) => agent.parentId !== null && (agent.status === 'working' || agent.status === 'waiting')) ?? [];
  const main = activities.findLast((activity) => activity.agentId === 'main' && activity.command !== 'agent.spawn' && isRunning(activity));
  const count = (...statuses: string[]) => activities.filter((activity) => statuses.includes(activity.status)).length;
  const blocked = count('blocked');
  return (
    <section className="app-board" aria-label="하는 일">
      <div>
        <StatusIcon status={main?.status ?? 'running'} />
        <span className="app-board-text">{main ? `${main.text}${main.stage ? ` · ${main.stage}` : ''}` : '생각하는 중'}</span>
        <small>끝남 {count('done', 'partial', 'skipped')}{blocked > 0 && ` · 못 함 ${blocked}`}</small>
        <Button size="xs" variant={following ? 'subtle' : 'ghost'} aria-pressed={following} title="에이전트가 보는 곳으로 화면이 따라갑니다" onClick={() => commands.run(ToggleFollow)}><Icon name="eye" size={12} />따라가기</Button>
      </div>
      {helpers.map(({ agentId, name, status }) => {
        const own = activities.filter((activity) => activity.agentId === agentId);
        return (
          <div key={agentId}>
            <StatusIcon status={status === 'waiting' ? 'asking' : 'running'} />
            <b>{name}</b>
            <span className="app-board-text">{(own.findLast(isRunning) ?? own.at(-1))?.text ?? '시작하는 중'}</span>
            <small>{own.length}</small>
          </div>
        );
      })}
      {jobs.map((job) => <Job key={job.jobId} job={job} />)}
    </section>
  );
}

function Job({ job: { jobId, kind, status, done, total } }: { job: JobInfo }) {
  const commands = useService(ICommandService);
  return (
    <div>
      <StatusIcon status={status === 'queued' ? 'queued' : 'running'} />
      <span className="app-board-text">{jobLabel(kind)}</span>
      {total !== null && <small>{done ?? 0}/{total}</small>}
      <Button size="xs" variant="ghost" onClick={() => commands.run(ControlBackgroundJob, { jobId, action: 'stop' })}>멈추기</Button>
    </div>
  );
}
