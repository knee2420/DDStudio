import { Badge } from 'design-kit/core/display/badge';
import { Progress } from 'design-kit/core/display/progress';
import { Button, IconButton } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { useEffect, useMemo, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { agoText, spentText } from '../../../../base/common/dates';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../../../workbench/browser/icons';
import { getTaskListParts } from '../../../../workbench/common/taskLooks';
import { IBackgroundTasksService, OpenBackgroundTask, toRows, type TaskGroup, type TaskRow } from '../common/backgroundTasks';
import { AskedBy, TaskQuestions, TaskStatus, useAct } from './taskParts';

const GROUPS: readonly { id: TaskGroup; title: string }[] = [
  { id: 'asking', title: '확인 필요' },
  { id: 'running', title: '하는 중' },
  { id: 'waiting', title: '기다림' },
  { id: 'finished', title: '끝남' },
];

/** 왼쪽 칸. 대화에서 일하는 에이전트와 그 보조, 문서에서 바로 시킨 일, 뒤에서 도는 일이 모두 여기에 보인다 */
export function TasksView() {
  const jobs = useObservable(useService(IBackgroundTasksService).jobs);
  const rows = useMemo(() => toRows(jobs ?? []), [jobs]);
  const now = useNow();
  return (
    <div className="app-tasks">
      {jobs !== null && rows.length === 0 && <p className="app-empty">에이전트가 하는 일과 뒤에서 도는 일이 여기에 나옵니다</p>}
      {GROUPS.map(({ id, title }) => {
        const own = rows.filter(({ group }) => group === id);
        return (
          own.length > 0 && (
            <section key={id} aria-label={title}>
              <h4>{title} <Badge variant="accent">{own.length}</Badge></h4>
              {own.map((row) => <Row key={row.job.id} row={row} now={now} />)}
            </section>
          )
        );
      })}
      {getTaskListParts().map(({ id, component: Part }) => <Part key={id} />)}
    </div>
  );
}

/** 「3분 전」이 멈춰 있지 않게 */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function Row({ row: { job, group, done, total }, now }: { row: TaskRow; now: number }) {
  const tasks = useService(IBackgroundTasksService);
  const commands = useService(ICommandService);
  const act = useAct();
  const isFinished = group === 'finished';
  return (
    <article className="app-task-row" data-unseen={isFinished && !job.seen ? '' : undefined}>
      <Pressable className="app-task-title" title={job.title} onClick={() => commands.run(OpenBackgroundTask, { jobId: job.id })}>
        <span className="app-task-head"><strong>{job.title}</strong>{isFinished && <TaskStatus status={job.status} />}</span>
        <small>
          <span>{job.label}{!isFinished && total > 1 && ` · ${done}/${total}`}</span>
          <span> · {job.finishedAt === null ? `${agoText(job.createdAt, now)} 맡김` : `${agoText(job.finishedAt, now)} · ${spentText(job.finishedAt - job.createdAt)} 걸림`}</span>
          {isFinished && !job.seen && <mark> · 새로 끝남</mark>}
        </small>
        {/* 묻고 있는 것은 바로 아래에 답할 자리와 함께 보인다 */}
        {group !== 'asking' && job.note && <span className="app-task-note" title={job.note} role={job.overdue > 0 ? 'alert' : undefined}>{job.note}</span>}
      </Pressable>
      {!isFinished && total > 1 && <Progress value={done} max={Math.max(total, 1)} aria-label={`${job.title} 진행률`}><Progress.Track><Progress.Indicator /></Progress.Track></Progress>}
      {group === 'asking' && <TaskQuestions jobId={job.id} kind={job.kind} />}
      <div className="app-task-actions">
        <AskedBy job={job} />
        {isFinished ? (
          <IconButton label={`${job.title} 지우기`} title="지우기" onClick={() => act(tasks.forget(job.id))}><Icon name="trash" size={14} /></IconButton>
        ) : (
          <Button size="xs" variant="ghost" aria-label={`${job.title} 멈추기`} disabled={job.status === 'stopping'} onClick={() => act(tasks.stop(job.id))}><Icon name="stop" size={12} /> 멈추기</Button>
        )}
      </div>
    </article>
  );
}
