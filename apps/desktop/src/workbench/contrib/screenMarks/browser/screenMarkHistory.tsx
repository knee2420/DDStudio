import { Badge } from 'design-kit/core/display/badge';
import { Button, IconButton } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { useObservable } from '../../../../base/browser/useObservable';
import { baseName } from '../../../../base/common/path';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../../browser/icons';
import { GoToMark, IScreenMarksService, SetScreenMarkJobStatus, type ScreenMarkJob } from '../common/screenMarks';

const docLabel = (job: ScreenMarkJob): string => {
  const uris = [...new Set(job.marks.map((mark) => mark.target.uri).filter((uri): uri is string => uri !== null))];
  if (uris.length === 0) return `${job.marks.length}곳`;
  const first = baseName(uris[0]!);
  return uris.length > 1 ? `${first} 외 ${uris.length - 1} · ${job.marks.length}곳` : `${first} · ${job.marks.length}곳`;
};

/** 작업 목록(TasksView) 아래에서 작업별 화면 표시 on / off / done(이력)을 전환한다 */
export function ScreenMarkJobsPart() {
  const service = useService(IScreenMarksService);
  const jobs = [...useObservable(service.jobs)].sort((a, b) => b.updatedAt - a.updatedAt);
  if (jobs.length === 0) return null;
  const active = jobs.filter((job) => job.status !== 'done');
  const archived = jobs.filter((job) => job.status === 'done');
  return (
    <>
      {active.length > 0 && (
        <section aria-label="문서 표시">
          <h4>문서 표시 <Badge variant="accent">{active.length}</Badge></h4>
          {active.map((job) => <JobRow key={job.jobId} job={job} />)}
        </section>
      )}
      {archived.length > 0 && (
        <section aria-label="표시 이력">
          <h4>표시 이력 <Badge variant="accent">{archived.length}</Badge></h4>
          {archived.map((job) => <JobRow key={job.jobId} job={job} />)}
        </section>
      )}
    </>
  );
}

function JobRow({ job }: { job: ScreenMarkJob }) {
  const service = useService(IScreenMarksService);
  const commands = useService(ICommandService);
  const isOn = job.status === 'on';
  const isDone = job.status === 'done';
  return (
    <article className="app-task-row">
      <Pressable className="app-task-title" title={job.label} onClick={() => commands.run(GoToMark, { jobId: job.jobId })}>
        <span className="app-task-head">
          <strong>{job.label || '짚은 곳'}</strong>
          <small className="app-screen-status" data-status={job.status}>{isOn ? '켜짐' : isDone ? '이력' : '꺼짐'}</small>
        </span>
        <small>{docLabel(job)}</small>
      </Pressable>
      <div className="app-task-actions">
        <Button size="xs" variant={isOn ? 'subtle' : 'outline'} onClick={() => commands.run(SetScreenMarkJobStatus, { jobId: job.jobId, status: isOn ? 'off' : 'on' })}>
          {isOn ? '끄기' : isDone ? '다시 켜기' : '켜기'}
        </Button>
        {!isDone ? (
          <Button size="xs" variant="ghost" onClick={() => commands.run(SetScreenMarkJobStatus, { jobId: job.jobId, status: 'done' })}>이력으로</Button>
        ) : (
          <IconButton label={`${job.label} 표시 이력 지우기`} title="지우기" onClick={() => void service.removeJob(job.jobId)}>
            <Icon name="trash" size={14} />
          </IconButton>
        )}
      </div>
    </article>
  );
}
