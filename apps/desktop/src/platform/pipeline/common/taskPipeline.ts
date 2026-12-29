import type { Pipeline } from 'pipeline';
import type { Feature } from '../../entitlement/common/features';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';

/** 모델을 쓰려는 부탁 하나 */
export interface AgentCall {
  /** 어느 기능에서 부르는지. 요금제를 이것으로 본다 */
  readonly feature: Feature;
}

/** 에이전트에게 일을 맡기거나 모델에게 물을 때 지나는 통로. 막히면 던진다. 단계는 이름으로 자리를 정해 더한다 */
export const ITaskPipeline = createServiceIdentifier<ITaskPipeline>('taskPipeline');
export interface ITaskPipeline {
  readonly use: Pipeline<AgentCall>['use'];
  enter(call: AgentCall): Promise<void>;
}
