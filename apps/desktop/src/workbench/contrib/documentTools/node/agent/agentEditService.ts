import type { EditResult, SnapshotInput } from 'contracts';
import { createId } from '../../../../../base/common/ids';
import { Disposable } from '../../../../../base/common/lifecycle';
import { hostContributions } from '../../../../../platform/instantiation/common/contributions';
import { registerSingleton } from '../../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../../platform/ipc/common/channels';
import { Replies } from '../../../../../platform/ipc/common/replies';
import { ISnapshotHostService } from '../../../../../platform/snapshots/common/snapshots';
import { ITelemetryService } from '../../../../../platform/telemetry/common/telemetry';
import { AnswerEdit, ApplyEdit, IAgentEditHostService, ReadLive } from '../../common/agent/agentEdit';

interface Reply {
  snapshot: SnapshotInput | null;
  result: EditResult | null;
}

class AgentEditHostService extends Disposable implements IAgentEditHostService {
  private readonly replies = new Replies<Reply>();

  constructor(
    private readonly channel: IWindowChannel,
    private readonly snapshots: ISnapshotHostService,
    private readonly telemetry: ITelemetryService,
  ) {
    super();
    this.register(
      channel.handle(AnswerEdit, ({ requestId, snapshot, result, error }) => {
        if (error) this.replies.reject(requestId, error);
        else this.replies.resolve(requestId, { snapshot, result });
      }),
    );
    snapshots.setLiveReader(async (uri) => {
      const requestId = createId('read');
      // 화면이 없거나 늦으면 파일의 글로 한다
      return this.replies.ask(requestId, () => channel.notify(ReadLive, { requestId, uri }), 3000).then(({ snapshot }) => snapshot, () => null);
    });
  }

  async apply({ request, ...edit }: Parameters<IAgentEditHostService['apply']>[0], signal: AbortSignal) {
    const requestId = createId('edit');
    const { snapshot, result } = await this.telemetry.measure('agent.edit', (measurement) =>
      this.replies.ask(requestId, () => this.channel.notify(ApplyEdit, { request: { ...request, requestId }, ...edit, skipped: [...edit.skipped], ...(this.telemetry.enabled && { carrier: measurement.carrier() }) }), 30_000, signal),
    );
    if (!snapshot || !result) throw new AppError('io_error', '화면이 고친 결과를 돌려주지 않았습니다');
    const [saved] = await this.snapshots.save(request.taskId, [snapshot]);
    return { result, snapshot: saved! };
  }
}
registerSingleton(IAgentEditHostService, AgentEditHostService, [IWindowChannel, ISnapshotHostService, ITelemetryService]);

class AgentEditHost {
  constructor(..._services: unknown[]) {}
}
hostContributions.register('agentEdit', AgentEditHost, [IAgentEditHostService]);
