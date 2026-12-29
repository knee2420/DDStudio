import { createPipeline } from 'pipeline';
import { IEntitlementHostService } from '../../entitlement/common/entitlement';
import { registerSingleton } from '../../instantiation/common/extensions';
import { ITaskPipeline, type AgentCall } from '../common/taskPipeline';

class TaskPipeline implements ITaskPipeline {
  private readonly pipeline = createPipeline<AgentCall>({ name: 'task', required: ['plan'] });
  readonly use = this.pipeline.use;

  constructor(entitlements: IEntitlementHostService) {
    this.use({
      name: 'plan',
      run: async ({ feature }) => {
        await entitlements.ready;
        entitlements.require(feature);
      },
    });
  }
  async enter(call: AgentCall): Promise<void> {
    await this.pipeline.runOrThrow(call);
  }
}
registerSingleton(ITaskPipeline, TaskPipeline, [IEntitlementHostService]);
