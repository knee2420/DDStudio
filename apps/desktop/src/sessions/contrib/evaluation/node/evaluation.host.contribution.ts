import { Disposable } from '../../../../base/common/lifecycle';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { GetEvaluation } from '../../../services/tasks/common/tasks';
import { IEvaluationHostService } from '../common/evaluation';
import './evaluationStore';
import './evaluationTools';
import './compareMethods/claimsBalance';
import './compareMethods/claimsCoverage';
import './compareMethods/footnotesPair';
import './compareMethods/questionsCoverage';
import './compareMethods/textLeftover';

class EvaluationHost extends Disposable {
  constructor(channel: IWindowChannel, evaluations: IEvaluationHostService) {
    super();
    this.register(channel.handle(GetEvaluation, async ({ taskId }) => ({ evaluation: await evaluations.ofTask(taskId) })));
  }
}
hostContributions.register('evaluation', EvaluationHost, [IWindowChannel, IEvaluationHostService]);
