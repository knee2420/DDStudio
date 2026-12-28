import type { Answer, Ask } from 'contracts';
import type { IObservable } from '../../../../base/common/observable';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

/** 이번만, 이 일이 끝날 때까지, 늘, 안 됨 */
export const AnswerApproval = defineCommand<{ answer: Answer }>('agent.answerApproval');
/** 고르거나, 직접 쓰거나, 건너뛴다 */
export const AnswerQuestion = defineCommand<{ answer: Answer }>('agent.answerQuestion');

export const IAskService = createServiceIdentifier<IAskService>('askService');
/** 답을 기다리는 물음 모두. 어느 본체가 물었든 답은 여기로 준다 */
export interface IAskService {
  readonly pending: IObservable<readonly Ask[]>;
  /** 이미 답했거나 없는 물음이면 `not_found` */
  answer(answer: Answer): Promise<void>;
}
