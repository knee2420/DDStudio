import { Spinner } from 'design-kit/core/display/spinner';
import { Button } from 'design-kit/core/inputs/button';
import { useEffect } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { describeItem, type TaskItem } from '../../../../platform/backgroundTasks/common/backgroundTasks';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { getTaskLook, type TaskLook } from '../../../../workbench/common/taskLooks';
import { IBackgroundTasksService } from '../common/backgroundTasks';
import { AskedBy, TaskQuestions, TaskStatus, useAct, useTaskDetail } from './taskParts';

const timeOf = (at: number) => new Date(at).toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

/** 가운데 탭. 작업 하나의 항목과 딸린 작업을 모두 보인다 */
export function TaskTab({ params }: { params: Readonly<Record<string, unknown>> }) {
  const jobId = String(params['jobId'] ?? '');
  const tasks = useService(IBackgroundTasksService);
  const detail = useTaskDetail(jobId);
  const isUnseen = detail?.finishedAt != null && !detail.seen;
  useEffect(() => {
    // 못 적어도 다음에 열 때 다시 적는다
    if (isUnseen) tasks.markSeen(jobId).catch(() => undefined);
  }, [tasks, jobId, isUnseen]);
  if (detail === undefined) return <div className="app-empty"><Spinner label="작업 여는 중" /></div>;
  if (detail === null) return <p className="app-empty">지운 작업입니다</p>;
  return <div className="app-task-tab"><Job jobId={jobId} isTop /></div>;
}

function Job({ jobId, isTop = false }: { jobId: string; isTop?: boolean }) {
  const tasks = useService(IBackgroundTasksService);
  const act = useAct();
  const job = useTaskDetail(jobId);
  // 나중 것이 앞에 오므로 뒤집어 한 차례대로 보인다
  const children = (useObservable(tasks.jobs) ?? []).filter(({ parentId }) => parentId === jobId).toReversed();
  if (!job) return null;
  const { title, status, items, kind, finishedAt, createdAt, canRerun } = job;
  const Heading = isTop ? 'h2' : 'h3';
  return (
    <section className="app-task-job" aria-label={title}>
      <header>
        <Heading>{title}</Heading>
        <TaskStatus status={status} />
        {isTop && <small>{timeOf(createdAt)}</small>}
        {isTop && <AskedBy job={job} />}
        <span />
        {finishedAt === null && <Button size="sm" variant="outline" disabled={status === 'stopping'} onClick={() => act(tasks.stop(jobId))}>멈추기</Button>}
        {isTop && canRerun && <Button size="sm" variant="outline" onClick={() => act(tasks.rerun(jobId))}>안 된 것만 다시</Button>}
      </header>
      <TaskQuestions jobId={jobId} kind={kind} />
      <ul>{items.map((item) => <Item key={item.id} item={item} open={getTaskLook(kind)?.open} />)}</ul>
      {children.map(({ id }) => <Job key={id} jobId={id} />)}
    </section>
  );
}

function Item({ item, open }: { item: TaskItem; open: TaskLook['open'] }) {
  return (
    <li>
      <TaskStatus status={item.status} />
      <span>
        <strong>{item.label}</strong>
        <small>{describeItem(item)}{item.attempts > 1 && ` (${item.attempts}번째)`}</small>
      </span>
      {open && item.status === 'done' && <OpenItem item={item} open={open} />}
    </li>
  );
}
function OpenItem({ item, open: { label, useOpen } }: { item: TaskItem; open: NonNullable<TaskLook['open']> }) {
  const open = useOpen();
  return <Button size="xs" variant="ghost" aria-label={`${item.label} ${label}`} onClick={() => open(item)}>{label}</Button>;
}
