import { Badge } from 'design-kit/core/display/badge';
import { Progress } from 'design-kit/core/display/progress';
import { Button } from 'design-kit/core/inputs/button';
import type { ItemStatus, ItemView, JobView } from '../../src/index';

const STATUS: Record<ItemStatus, { text: string; variant: 'neutral' | 'accent' | 'success' | 'danger' | 'warning' | 'outline' }> = {
  waiting: { text: '기다림', variant: 'outline' },
  running: { text: '하는 중', variant: 'accent' },
  paused: { text: '딸린 일 기다림', variant: 'neutral' },
  asking: { text: '답 기다림', variant: 'warning' },
  retrying: { text: '곧 다시', variant: 'warning' },
  stopping: { text: '멈추는 중', variant: 'warning' },
  done: { text: '됨', variant: 'success' },
  partial: { text: '일부만 됨', variant: 'warning' },
  failed: { text: '안 됨', variant: 'danger' },
  stopped: { text: '멈춤', variant: 'neutral' },
  interrupted: { text: '끊김', variant: 'danger' },
};
const ENDED: ItemStatus[] = ['done', 'partial', 'failed', 'stopped', 'interrupted'];

const StatusBadge = ({ status }: { status: ItemStatus }) => <Badge variant={STATUS[status].variant}>{STATUS[status].text}</Badge>;

function detail(item: ItemView): string {
  if (item.question) return item.question;
  if (item.overdue) return '멈추라고 했지만 아직 돌고 있습니다';
  if (item.status === 'retrying' && item.failure) return `${item.failure.message}. 잠시 뒤 다시 합니다`;
  if (item.failure) return item.failure.message;
  if (item.missing) return `${item.summary}. 빠진 것: ${item.missing}`;
  const progress = item.progress ? ` ${item.progress.done} / ${item.progress.total}` : '';
  return item.summary ?? `${item.doing ?? ''}${progress}`;
}

export type Act = (label: string, method: string, input: unknown) => void;

/** 작업 하나와 그 안의 항목, 딸린 작업 */
export function JobCard({ job, jobs, act, stop = 'stop', onOpen }: { job: JobView; jobs: JobView[]; act: Act; stop?: string; /** 결과를 열어 볼 수 있으면 준다 */ onOpen?: (item: ItemView) => void }) {
  const ended = ENDED.reduce((sum, status) => sum + job.counts[status], 0);
  const undone = ended - job.counts.done;
  const finished = job.finishedAt !== null;
  const children = jobs.filter((one) => one.parent?.jobId === job.id);
  return (
    <section className="db-pane bt-pane bt-job" aria-label={job.title} data-testid="job">
      <div className="db-row">
        <strong>{job.title}</strong>
        <StatusBadge status={job.status} />
        <span data-testid="counts">
          {(Object.keys(STATUS) as ItemStatus[]).filter((status) => job.counts[status] > 0).map((status) => `${STATUS[status].text} ${job.counts[status]}`).join(' · ')}
        </span>
        {!job.parent && <Badge variant="outline">{job.owner}</Badge>}
        {!finished && <Button size="xs" variant="outline" aria-label={`${job.title} 멈추기`} onClick={() => act(`멈추기: ${job.title}`, stop, { id: job.id })}>멈추기</Button>}
        {finished && undone > 0 && !job.parent && !onOpen && <Button size="xs" variant="outline" aria-label={`${job.title} 안 된 것만 다시`} onClick={() => act(`다시: ${job.title}`, 'rerun', { id: job.id })}>안 된 것만 다시 ({undone})</Button>}
        {finished && !job.parent && !onOpen && <Button size="xs" variant="ghost" aria-label={`${job.title} 지우기`} onClick={() => act(`지우기: ${job.title}`, 'forget', { id: job.id })}>지우기</Button>}
      </div>
      <Progress value={ended} max={job.items.length} aria-label={`${job.title} 진행률`}>
        <Progress.Track><Progress.Indicator /></Progress.Track>
      </Progress>
      <details open>
        <summary>항목 {job.items.length}개</summary>
        <table className="db-spec-table bt-table">
          <thead>
            <tr><th>항목</th><th>상태</th><th>시도</th><th>내용</th><th>동작</th></tr>
          </thead>
          <tbody>
            {job.items.map((item) => (
              <tr key={item.id}>
                <td>{item.label}{item.copies > 1 && ` (같은 것 ${item.copies}개)`}</td>
                <td><StatusBadge status={item.status} /></td>
                <td>{item.attempts}</td>
                <td className="bt-output">{detail(item)}</td>
                <td>
                  <div className="db-row">
                    {onOpen && item.status === 'done' && <Button size="xs" variant="outline" aria-label={`${item.label} 결과 보기`} onClick={() => onOpen(item)}>보기</Button>}
                    {item.status === 'asking' && item.questionDetail === null && ['표로', '글로'].map((value) => (
                      <Button key={value} size="xs" variant="primary" onClick={() => act(`답: ${value}`, 'answer', { id: item.id, value })}>{value}</Button>
                    ))}
                    {!ENDED.includes(item.status) && item.status !== 'stopping' && (
                      <Button size="xs" variant="ghost" aria-label={`${item.label} 멈추기`} onClick={() => act(`멈추기: ${item.label}`, stop, { id: item.id })}>멈추기</Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      {children.map((child) => <JobCard key={child.id} job={child} jobs={jobs} act={act} stop={stop} onOpen={onOpen} />)}
    </section>
  );
}
