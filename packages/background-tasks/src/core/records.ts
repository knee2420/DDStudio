import type { ItemRecord, ItemStatus, JobRecord, JobStatus, JobView, TaskKind } from './types';

const STATUSES: ItemStatus[] = ['waiting', 'running', 'paused', 'asking', 'retrying', 'stopping', 'done', 'partial', 'failed', 'stopped', 'interrupted'];
const SETTLED = new Set<ItemStatus>(['done', 'partial', 'failed', 'stopped', 'interrupted']);

export const isSettled = (status: ItemStatus) => SETTLED.has(status);

/** 처음 상태. 다시 할 때도 같은 자리로 되돌린다 */
export const FRESH = {
  status: 'waiting',
  attempts: 0,
  cuts: 0,
  doing: null,
  progress: null,
  startedAt: null,
  finishedAt: null,
  retryAt: null,
  question: null,
  questionDetail: null,
  overdue: false,
  summary: null,
  missing: null,
  failure: null,
} as const satisfies Partial<ItemRecord>;

export function countItems(items: readonly ItemRecord[]) {
  const counts = Object.fromEntries(STATUSES.map((status) => [status, 0])) as Record<ItemStatus, number>;
  for (const item of items) counts[item.status] += 1;
  return counts;
}

function jobStatus(counts: Record<ItemStatus, number>, total: number): JobStatus {
  if (counts.stopping > 0) return 'stopping';
  if (counts.running + counts.paused + counts.asking + counts.retrying > 0) return 'running';
  if (counts.waiting > 0) return counts.waiting === total ? 'waiting' : 'running';
  if (counts.done === total) return 'done';
  // 하나라도 건졌으면 실패로 뭉뚱그리지 않는다
  if (counts.done + counts.partial > 0) return 'partial';
  if (counts.interrupted > 0) return 'interrupted';
  return counts.failed > 0 ? 'failed' : 'stopped';
}

export function toView({ v: _v, items, ...job }: JobRecord, kind: TaskKind | undefined): JobView {
  const counts = countItems(items);
  return structuredClone({
    ...job,
    status: jobStatus(counts, items.length),
    known: kind !== undefined,
    label: kind?.label ?? job.kind,
    counts,
    items: items.map(({ input: _input, ...item }) => item),
  });
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** 디스크에서 읽은 것이 쓸 수 있는 모양인지 본다. 아니면 null이고, 디스크의 것은 그대로 둔다 */
export function readJob(value: unknown): JobRecord | null {
  if (!isObject(value) || value['v'] !== 1 || !Array.isArray(value['items']) || value['items'].length === 0) return null;
  if (![value['id'], value['kind'], value['title'], value['owner']].every((field) => typeof field === 'string')) return null;
  const good = value['items'].every((item) => isObject(item) && typeof item['id'] === 'string' && typeof item['key'] === 'string' && STATUSES.includes(item['status'] as ItemStatus));
  return good ? (value as unknown as JobRecord) : null;
}
