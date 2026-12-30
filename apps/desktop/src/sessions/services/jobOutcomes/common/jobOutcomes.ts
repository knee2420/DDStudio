import { ReviewSummary, TaskId, Uri, type ConversationId, type HunkId } from 'contracts';
import { z } from 'zod';
import type { IObservable } from '../../../../base/common/observable';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { defineRequest } from '../../../../platform/ipc/common/ipc';
import { defineRecords } from '../../../../platform/storage/common/records';

// 시킨 한 번(job)이 고친 것을 사람이 어떻게 했는지. 시킨 말과 답은 세션의 말에 있고, 여기에는 그 결과만 둔다

export const JobOutcome = z.object({
  /** 대화에서 시킨 것은 작업의 번호, 문서에서 바로 시킨 것은 그 일의 번호 */
  jobId: TaskId,
  /** 승인을 거친 것. 문서마다 */
  reviews: z.array(ReviewSummary).default([]),
  /** 승인 없이 바로 넣은 것. 사람이 뺐으면 isApplied가 false */
  direct: z.object({ uri: Uri, isApplied: z.boolean(), text: z.string() }).nullable().default(null),
  /** 아직 에이전트에게 알리지 않은 것 */
  untold: z.array(ReviewSummary).default([]),
});
export type JobOutcome = z.infer<typeof JobOutcome>;
export const OutcomeRecords = defineRecords('job_outcomes', JobOutcome);

const PendingEdits = z.object({ sessionId: z.string(), jobId: TaskId, uri: Uri, hunkIds: z.array(z.string()) });
/** 세션이 고쳐 놓고 아직 승인을 기다리는 곳. 열지 않은 문서도 든다 */
export interface PendingEdits {
  sessionId: ConversationId;
  jobId: TaskId;
  uri: Uri;
  hunkIds: HunkId[];
}
export const ListPendingEdits = defineRequest('workbench.jobOutcomes.pending', {}, { pending: z.array(PendingEdits) });

const TEXTS = 50;
/** 문서마다 모은다. 물렀으면 뺀다 */
export function addDecision(reviews: readonly ReviewSummary[], { uri, status, count, texts, isUndone }: { uri: Uri; status: 'kept' | 'reverted'; count: number; texts: readonly string[]; isUndone: boolean }): ReviewSummary[] {
  const before = reviews.find((each) => each.uri === uri) ?? { uri, kept: 0, reverted: 0, revertedTexts: [] };
  const revertedTexts = [...before.revertedTexts];
  for (const text of texts) {
    if (!isUndone) revertedTexts.push(text);
    else if (revertedTexts.includes(text)) revertedTexts.splice(revertedTexts.lastIndexOf(text), 1);
  }
  const next: ReviewSummary = { ...before, [status]: Math.max(0, before[status] + (isUndone ? -count : count)), revertedTexts: revertedTexts.slice(-TEXTS) };
  return [...reviews.filter((each) => each !== before), ...(next.kept + next.reverted > 0 ? [next] : [])];
}
/** 여러 일의 것을 문서마다 하나로 */
export function mergeReviews(all: readonly ReviewSummary[]): ReviewSummary[] {
  const byUri = new Map<Uri, ReviewSummary>();
  for (const review of all) {
    const before = byUri.get(review.uri);
    byUri.set(review.uri, before ? { uri: review.uri, kept: before.kept + review.kept, reverted: before.reverted + review.reverted, revertedTexts: [...before.revertedTexts, ...review.revertedTexts].slice(-TEXTS) } : review);
  }
  return [...byUri.values()];
}

export const IJobOutcomes = createServiceIdentifier<IJobOutcomes>('jobOutcomes');
export interface IJobOutcomes {
  readonly all: IObservable<readonly JobOutcome[]>;
  readonly pending: IObservable<readonly PendingEdits[]>;
  /** 본체에서 새로 받는다 */
  readPending(): Promise<readonly PendingEdits[]>;
  /** 승인 없이 바로 넣은 글을 적는다. 뺐으면 isApplied를 false로 */
  setApplied(jobId: TaskId, uri: Uri, isApplied: boolean, text: string): Promise<void>;
  /** 이 일들에서 정한 것 가운데 아직 알리지 않은 것. 꺼내면 알린 것으로 친다 */
  take(jobIds: readonly TaskId[]): Promise<ReviewSummary[]>;
}
