import { FindHit, Hunk, ReviewFile, Uri, type BatchId, type HunkId, type Ref, type TaskId } from 'contracts';
import { z } from 'zod';
import type { Event } from '../../../../base/common/event';
import type { IDisposable } from '../../../../base/common/lifecycle';
import type { IObservable } from '../../../../base/common/observable';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { defineRequest } from '../../../../platform/ipc/common/ipc';

/** 이것이 끝난 뒤에 화면의 글을 바꾼다. 보관하지 못하면 고치지 않는다 */
export const SaveReview = defineRequest('workbench.review.save', { uri: Uri, review: ReviewFile.nullable() });
export const LoadReview = defineRequest('workbench.review.load', { uri: Uri }, { review: ReviewFile.nullable() });
/** 열지 않은 문서까지, 문서마다 남은 수 */
export const ListReviews = defineRequest('workbench.review.list', {}, { reviews: z.array(z.object({ uri: Uri, count: z.number() })) });

export const REVIEW_VIEW = 'review';

/** uri를 비우면 승인 대기가 있는 문서 모두, hunkIds를 비우면 그 문서 모두 */
export interface HunkChoice {
  uri?: Uri | null;
  hunkIds?: HunkId[] | null;
  /** 「본문」, 「표」처럼 묶음으로 고를 때 */
  group?: string | null;
}
export const KeepEdits = defineCommand<HunkChoice | void, { left: number }>('edit.keep');
export const RevertEdits = defineCommand<HunkChoice | void, { left: number }>('edit.revert');
/** 방금 정한 것을 물러 다시 승인 대기로. uri를 비우면 지금 문서 */
export const RestoreEdits = defineCommand<{ uri?: Uri } | void, { left: number }>('edit.restore');
export const IncludeSkipped = defineCommand<{ uri: Uri; hitIds: string[] }, { hunks: Hunk[] }>('edit.includeSkipped');
/** 다음이나 이전 고친 곳으로 */
export const GoToNextEdit = defineCommand('edit.next');
export const GoToPreviousEdit = defineCommand('edit.previous');

/** 문서 하나의 승인 대기 */
export interface DocumentReview {
  uri: Uri;
  before: string;
  after: string;
  hunks: readonly Hunk[];
  skipped: readonly FindHit[];
}

/** 한 일이 고친 곳을 사람이 어떻게 했는지 */
export interface ReviewDecision {
  taskId: TaskId;
  uri: Uri;
  status: 'kept' | 'reverted';
  /** 되돌린 것이면 그 글들 */
  texts: readonly string[];
  /** 고친 곳의 수 */
  count: number;
  /** 정했던 것을 물렀다 */
  isUndone: boolean;
}

export interface EditProposal {
  uri: Uri;
  /** 고친 뒤의 글 전체 */
  text: string;
  taskId: TaskId;
  batchId: BatchId;
  reason: string;
  refs?: readonly Ref[];
  /** 글은 그대로 두고 옆에 붙이기만 할 것 */
  suggestions?: readonly { before: string; after: string; target: Hunk['target'] }[];
  skipped?: readonly FindHit[];
  /** 「고쳐도 됨」이면 묻지 않고 바로 승인한다. 되살릴 수는 있다 */
  keep?: boolean;
}

export const IReviewService = createServiceIdentifier<IReviewService>('reviewService');
export interface IReviewService {
  /** event.review.changed */
  readonly onDidChange: Event<Uri>;
  /** 승인 대기의 수. 열지 않은 문서도 든다 */
  readonly counts: IObservable<ReadonlyMap<Uri, number>>;
  /** 열린 문서의 승인 대기 */
  reviewOf(uri: Uri): IObservable<DocumentReview | null>;
  /** 에이전트가 고친 글을 승인 대기로 넣는다. 새로 생긴 고친 곳을 돌려준다 */
  propose(proposal: EditProposal): Promise<Hunk[]>;
  /** 승인한 글을 파일에 쓰기 전에 할 일. 실패하면 승인 대기로 그대로 둔다 */
  onWillKeep(participant: (uri: Uri, text: string) => Promise<void>): IDisposable;
  /** 남은 수를 돌려준다 */
  keep(choice: HunkChoice): Promise<number>;
  revert(choice: HunkChoice): Promise<number>;
  /** 건너뛴 자리도 바꾼다. 찾을 때 만들어 둔 새 글을 쓴다 */
  includeSkipped(uri: Uri, hitIds: readonly string[]): Promise<Hunk[]>;
  canRestore(uri: Uri): boolean;
  restore(uri: Uri): Promise<number>;
  /** 문서의 지금 고른 곳 */
  readonly active: IObservable<{ uri: Uri; hunkId: HunkId } | null>;
  setActive(active: { uri: Uri; hunkId: HunkId } | null): void;
  /** 정하거나, 정한 것을 물렀다. 시킨 일마다 따로 알린다 */
  readonly onDidDecide: Event<ReviewDecision>;
}
