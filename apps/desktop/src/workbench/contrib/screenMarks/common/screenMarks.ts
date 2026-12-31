import { MarkAnswer, MarkId, ScreenMark, TaskId, type SourceId, type Uri } from 'contracts';
import { z } from 'zod';
import type { IObservable } from '../../../../base/common/observable';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { defineNotice, defineRequest } from '../../../../platform/ipc/common/ipc';
import { defineRecords } from '../../../../platform/storage/common/records';

export const ScreenMarkJobStatus = z.enum(['on', 'off', 'done']);
export type ScreenMarkJobStatus = z.infer<typeof ScreenMarkJobStatus>;

/** 작업(job) 하나에 묶인 화면 표시와 on/off/done(이력) 상태 */
export const ScreenMarkJob = z.object({
  jobId: TaskId,
  label: z.string().default(''),
  status: ScreenMarkJobStatus.default('on'),
  marks: z.array(ScreenMark).default([]),
  excluded: z.array(MarkId).default([]),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type ScreenMarkJob = z.infer<typeof ScreenMarkJob>;
export const ScreenMarkRecords = defineRecords('screen_marks', ScreenMarkJob);

/** 문서와 원문 위에 짚기. 같은 번호면 그 표시를 바꾼다 */
export const ShowMarks = defineNotice('agent.view.mark', { taskId: TaskId, marks: z.array(ScreenMark), remove: z.array(MarkId) });
/** 뺀 자리는 본체가 기억해 막고, 답은 다음 `document.mark`에 실려 간다 */
export const RecordMarkAnswer = defineRequest('workbench.agent.answerMark', { taskId: TaskId, answer: MarkAnswer });

/** 표시에 답하기. 빼기, 다시 넣기, 한마디 */
export const AnswerScreenMark = defineCommand<{ markIds: MarkId[]; action: MarkAnswer['action']; text?: string | null }>('view.answerMark');
/** 비우면 다음 표시로, jobId를 주면 그 작업의 첫 표시를 켜고 이동한다 */
export const GoToMark = defineCommand<{ markId?: MarkId; jobId?: TaskId } | void>('view.goToMark');
/** 작업 단위로 화면 표시를 켜거나 끄거나 이력(done)으로 보낸다 */
export const SetScreenMarkJobStatus = defineCommand<{ jobId: TaskId; status: ScreenMarkJobStatus }>('view.setScreenMarkJobStatus');

export const IScreenMarksService = createServiceIdentifier<IScreenMarksService>('screenMarksService');
export interface IScreenMarksService {
  readonly jobs: IObservable<readonly ScreenMarkJob[]>;
  readonly all: IObservable<readonly ScreenMark[]>;
  of(uri: Uri | null, sourceId: SourceId | null): IObservable<readonly ScreenMark[]>;
  /** 사람이 뺀 것. 흐리게 보인다 */
  readonly excluded: IObservable<ReadonlySet<MarkId>>;
  readonly active: IObservable<MarkId | null>;
  setActive(markId: MarkId | null): void;
  setJobStatus(jobId: TaskId, status: ScreenMarkJobStatus): Promise<void>;
  removeJob(jobId: TaskId): Promise<void>;
  answer(markIds: readonly MarkId[], action: MarkAnswer['action'], text?: string | null): Promise<void>;
  clear(taskId: TaskId): void;
}
