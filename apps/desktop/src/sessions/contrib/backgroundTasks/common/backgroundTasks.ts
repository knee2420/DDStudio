import type { Event } from '../../../../base/common/event';
import type { IObservable } from '../../../../base/common/observable';
import type { TaskItem, TaskSummary } from '../../../../platform/backgroundTasks/common/backgroundTasks';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

export const TASKS_VIEW = 'backgroundTasks';
export const TASK_PANEL = 'backgroundTask';
export const ShowBackgroundTasks = defineCommand('background.show');
/** 자세히 보는 탭. 이미 열려 있으면 그 탭으로 간다 */
export const OpenBackgroundTask = defineCommand<{ jobId: string }>('background.open');

export type TaskDetail = TaskSummary & { items: TaskItem[] };

export const IBackgroundTasksService = createServiceIdentifier<IBackgroundTasksService>('backgroundTasksService');
/** 본체가 돌리는 일을 화면에서 본다 */
export interface IBackgroundTasksService {
  /** 최근 것부터. 아직 받지 못했으면 null */
  readonly jobs: IObservable<readonly TaskSummary[] | null>;
  readonly onDidChange: Event<ReadonlySet<string>>;
  detail(jobId: string): Promise<TaskDetail | null>;
  stop(id: string): Promise<void>;
  rerun(jobId: string): Promise<void>;
  /** 사람의 답 */
  answer(itemId: string, value: unknown): Promise<void>;
  forget(jobId: string): Promise<void>;
  markSeen(jobId: string): Promise<void>;
}

export type TaskGroup = 'asking' | 'running' | 'waiting' | 'finished';
/** 맨 위의 작업 하나와, 그 아래의 모든 작업에서 묻고 있는 수 */
export interface TaskRow {
  job: TaskSummary;
  group: TaskGroup;
  asking: number;
  /** 딸린 작업까지 센 항목. 딸린 것이 있으면 딸린 것만 센다 */
  done: number;
  total: number;
}
const sum = (counts: TaskSummary['counts']) => Object.values(counts).reduce((all, count) => all + count, 0);
export const ENDED_ITEMS = ['done', 'partial', 'failed', 'stopped', 'interrupted'] as const;
const endedOf = (counts: TaskSummary['counts']) => ENDED_ITEMS.reduce((all, status) => all + (counts[status] ?? 0), 0);

/** 목록에 보일 모양으로. 딸린 작업은 맡긴 작업의 줄에 모은다 */
export function toRows(jobs: readonly TaskSummary[]): TaskRow[] {
  const children = new Map<string, TaskSummary[]>();
  for (const job of jobs) if (job.parentId !== null) children.set(job.parentId, [...(children.get(job.parentId) ?? []), job]);
  const below = (id: string): TaskSummary[] => (children.get(id) ?? []).flatMap((job) => [job, ...below(job.id)]);
  return jobs
    .filter(({ parentId }) => parentId === null)
    .map((job) => {
      const under = below(job.id);
      const asking = [job, ...under].reduce((all, { counts }) => all + (counts.asking ?? 0), 0);
      const counted = under.length > 0 ? under : [job];
      return {
        job,
        asking,
        group: job.finishedAt !== null ? 'finished' : asking > 0 ? 'asking' : job.status === 'waiting' ? 'waiting' : 'running',
        done: counted.reduce((all, { counts }) => all + endedOf(counts), 0),
        total: counted.reduce((all, { counts }) => all + sum(counts), 0),
      };
    });
}
