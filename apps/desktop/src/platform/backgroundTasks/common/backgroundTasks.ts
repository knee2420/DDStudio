import type { BackgroundTasks, JobView, SeatStatus, TaskKind } from 'background-tasks';
import { TaskId } from 'contracts';
import { z } from 'zod';
import type { Event } from '../../../base/common/event';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import { defineNotice, defineRequest } from '../../ipc/common/ipc';

const ItemStatus = z.enum(['waiting', 'running', 'paused', 'asking', 'retrying', 'stopping', 'done', 'partial', 'failed', 'stopped', 'interrupted']);
const Counts = z.record(ItemStatus, z.number());
/** 목록에 보일 만큼만. 항목은 하나를 열 때 받는다 */
export const TaskSummary = z.object({
  id: z.string(),
  kind: z.string(),
  label: z.string(),
  title: z.string(),
  /** 맡긴 일. 사람이 직접 시켰으면 null */
  taskId: TaskId.nullable(),
  parentId: z.string().nullable(),
  /** 이 일이 딸린 세션. 여기서 이어 간다 */
  sessionId: z.string().nullable(),
  status: z.enum(['waiting', 'running', 'stopping', 'done', 'partial', 'failed', 'stopped', 'interrupted']),
  counts: Counts,
  /** 멈추라고 했는데 아직 돌고 있는 항목의 수 */
  overdue: z.number(),
  createdAt: z.number(),
  finishedAt: z.number().nullable(),
  seen: z.boolean(),
  /** 지금 무엇을 하는지, 끝났으면 무엇이 나왔거나 왜 안 됐는지. 한 줄 */
  note: z.string(),
  /** 안 된 것을 다시 맡길 수 있는지 */
  canRerun: z.boolean(),
});
export type TaskSummary = z.infer<typeof TaskSummary>;
export const TaskItem = z.object({
  id: z.string(),
  key: z.string(),
  label: z.string(),
  status: ItemStatus,
  attempts: z.number(),
  doing: z.string().nullable(),
  progress: z.object({ done: z.number(), total: z.number() }).nullable(),
  startedAt: z.number().nullable(),
  finishedAt: z.number().nullable(),
  retryAt: z.number().nullable(),
  question: z.string().nullable(),
  questionDetail: z.unknown(),
  overdue: z.boolean(),
  summary: z.string().nullable(),
  missing: z.string().nullable(),
  failure: z.object({ code: z.string(), message: z.string(), temporary: z.boolean() }).nullable(),
});
export type TaskItem = z.infer<typeof TaskItem>;
/** 항목 하나의 형편을 한 줄로 */
export function describeItem({ question, overdue, status, failure, missing, summary, doing, progress }: TaskItem): string {
  if (question) return question;
  if (overdue) return '멈추라고 했지만 아직 돌고 있습니다';
  if (status === 'retrying' && failure) return `${failure.message}. 잠시 뒤 다시 합니다`;
  if (status === 'stopped') return '도중에 멈췄습니다';
  if (failure) return failure.message;
  if (missing) return `${summary}. 빠진 것: ${missing}`;
  if (status === 'waiting') return '차례를 기다립니다';
  if (status === 'done' || status === 'partial') return summary || '끝났습니다';
  const now = [doing, progress && `${progress.done}/${progress.total}`].filter(Boolean).join(' ');
  return now || (status === 'stopping' ? '멈추는 중입니다' : '일하는 중입니다');
}
/** 작업 하나의 형편을 한 줄로. 여럿이면 지금 하는 것이나 안 된 것을 앞세운다 */
export function describeItems(items: readonly TaskItem[]): string {
  const [only] = items;
  if (!only) return '';
  if (items.length === 1) return describeItem(only);
  const isOver = items.every(({ finishedAt }) => finishedAt !== null);
  if (!isOver) {
    const now = items.find((item) => item.overdue || item.status === 'asking') ?? items.find(({ status }) => status === 'running') ?? items.find(({ status }) => status === 'retrying');
    return now ? [now.label, describeItem(now)].filter(Boolean).join(': ') : '차례를 기다립니다';
  }
  const bad = items.filter(({ status }) => status === 'failed' || status === 'interrupted');
  if (bad.length > 0) return `${items.length}개 가운데 ${bad.length}개 안 됨. ${bad[0]!.label}: ${describeItem(bad[0]!)}`;
  const done = items.filter(({ status }) => status === 'done' || status === 'partial').length;
  return done === items.length ? `${done}개를 마쳤습니다` : `${items.length}개 가운데 ${done}개를 하고 멈췄습니다`;
}
/** 자원마다 함께 쓰는 수 */
const Seat = z.object({ name: z.string(), limit: z.number(), running: z.number(), waiting: z.number() });

export const GetBackgroundTasks = defineRequest('workbench.background.list', {}, { jobs: z.array(TaskSummary), seats: z.array(Seat) });
export const GetBackgroundTask = defineRequest('workbench.background.get', { jobId: z.string() }, { job: TaskSummary.extend({ items: z.array(TaskItem) }).nullable() });
/** 작업이나 항목 하나를 멈춘다. 실제로 멈춘 뒤에 답한다 */
export const StopBackgroundTask = defineRequest('workbench.background.stop', { id: z.string() }, {});
export const RerunBackgroundTask = defineRequest('workbench.background.rerun', { jobId: z.string(), keys: z.array(z.string()).nullable().default(null) }, {});
/** answered가 false면 이미 답했거나 멈춘 물음이다 */
export const AnswerBackgroundTask = defineRequest('workbench.background.answer', { itemId: z.string(), value: z.unknown() }, { answered: z.boolean() });
export const ForgetBackgroundTask = defineRequest('workbench.background.forget', { jobId: z.string() }, {});
export const MarkBackgroundTaskSeen = defineRequest('workbench.background.seen', { jobId: z.string() }, {});
/** 바뀐 것의 번호만. 잦으면 모아서 보낸다 */
export const BackgroundTasksChanged = defineNotice('workbench.background.changed', { jobIds: z.array(z.string()) });

/** 사람이 직접 시킨 일의 owner. 에이전트가 맡긴 것은 그 일의 번호(TaskId)다 */
export const BY_PERSON = 'person';

export const IBackgroundTasksHostService = createServiceIdentifier<IBackgroundTasksHostService>('backgroundTasksHostService');
/** 여럿을 함께 돌리는 일. 종류는 기능이 켜질 때 등록하고, 모두 켠 뒤에 start를 한 번 부른다 */
export interface IBackgroundTasksHostService extends Pick<BackgroundTasks, 'submit' | 'wait' | 'rerun' | 'stop' | 'answer' | 'get' | 'input' | 'result'> {
  readonly onDidFinish: Event<JobView>;
  /** 바뀐 작업의 번호 */
  readonly onDidChange: Event<string>;
  /** endsItself는 시킨 일 자체를 돌리는 종류. 그 끝은 스스로 정하고, 다시 하기는 대화에서 한다. sessionOf는 맡긴 것에서 세션의 번호를 읽는다 */
  registerKind(kind: TaskKind, options?: { endsItself?: boolean; sessionOf?: (input: unknown) => string | null }): void;
  /** 이 작업이 낳은 작업 */
  childrenOf(jobId: string): JobView[];
  seats(): SeatStatus[];
  /** 남은 일을 이어서 한다 */
  start(): Promise<void>;
  /** 하던 것을 멈추고 적는다. DB를 닫기 전에 부른다 */
  close(): Promise<void>;
}
