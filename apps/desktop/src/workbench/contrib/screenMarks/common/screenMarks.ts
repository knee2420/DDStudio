import { MarkAnswer, MarkId, ScreenMark, TaskId, type SourceId, type Uri } from 'contracts';
import { z } from 'zod';
import type { IObservable } from '../../../../base/common/observable';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { defineNotice, defineRequest } from '../../../../platform/ipc/common/ipc';

/** 문서와 원문 위에 짚기. 같은 번호면 그 표시를 바꾼다 */
export const ShowMarks = defineNotice('agent.view.mark', { taskId: TaskId, marks: z.array(ScreenMark), remove: z.array(MarkId) });
/** 뺀 자리는 본체가 기억해 막고, 답은 다음 `document.mark`에 실려 간다 */
export const RecordMarkAnswer = defineRequest('workbench.agent.answerMark', { taskId: TaskId, answer: MarkAnswer });

/** 표시에 답하기. 빼기, 다시 넣기, 한마디 */
export const AnswerScreenMark = defineCommand<{ markIds: MarkId[]; action: MarkAnswer['action']; text?: string | null }>('view.answerMark');
/** 비우면 다음 표시로 */
export const GoToMark = defineCommand<{ markId: MarkId } | void>('view.goToMark');

export const IScreenMarksService = createServiceIdentifier<IScreenMarksService>('screenMarksService');
export interface IScreenMarksService {
  readonly all: IObservable<readonly ScreenMark[]>;
  of(uri: Uri | null, sourceId: SourceId | null): IObservable<readonly ScreenMark[]>;
  /** 사람이 뺀 것. 흐리게 보인다 */
  readonly excluded: IObservable<ReadonlySet<MarkId>>;
  readonly active: IObservable<MarkId | null>;
  setActive(markId: MarkId | null): void;
  answer(markIds: readonly MarkId[], action: MarkAnswer['action'], text?: string | null): Promise<void>;
  clear(taskId: TaskId): void;
}
