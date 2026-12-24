import type { Evaluation, TaskId } from 'contracts';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

export const EVALUATION_PANEL = 'evaluation';
/** 첫 번째부터 지금까지, 그때의 모습과 덜 된 점을 나란히 */
export const ShowEvaluation = defineCommand<{ taskId: TaskId }>('evaluation.show');

export const IEvaluationHostService = createServiceIdentifier<IEvaluationHostService>('evaluationHostService');
export interface IEvaluationHostService {
  ofTask(taskId: TaskId): Promise<Evaluation | null>;
  save(evaluation: Evaluation): Promise<void>;
}
