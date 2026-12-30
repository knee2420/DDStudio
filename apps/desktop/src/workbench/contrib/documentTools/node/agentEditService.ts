import type { EditResult, RequestId, SnapshotInput } from 'contracts';
import { createId } from '../../../../base/common/ids';
import { Deferred } from '../../../../base/common/async';
import { Disposable } from '../../../../base/common/lifecycle';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { ISnapshotHostService } from '../../../../platform/snapshots/common/snapshots';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { AnswerEdit, ApplyEdit, IAgentEditHostService, ReadLive } from '../common/agentEdit';

interface Reply {
  snapshot: SnapshotInput | null;
  result: EditResult | null;
}

/** 본체는 화면에 부탁할 수 없다. 알리고, 번호가 같은 답을 기다린다 */
class AgentEditHostService extends Disposable implements IAgentEditHostService {
  private readonly waiting = new Map<RequestId, Deferred<Reply>>();

  constructor(
    private readonly channel: IWindowChannel,
    private readonly snapshots: ISnapshotHostService,
    private readonly telemetry: ITelemetryService,
  ) {
    super();
    this.register(
      channel.handle(AnswerEdit, ({ requestId, snapshot, result, error }) => {
        const waiting = this.waiting.get(requestId);
        if (error) waiting?.reject(AppError.from(error));
        else waiting?.resolve({ snapshot, result });
      }),
    );
    snapshots.setLiveReader(async (uri) => {
      const requestId = createId('read');
      // 화면이 없거나 늦으면 파일의 글로 한다
      return this.ask(requestId, () => channel.notify(ReadLive, { requestId, uri }), 3000).then(({ snapshot }) => snapshot, () => null);
    });
  }

  async apply({ request, ...edit }: Parameters<IAgentEditHostService['apply']>[0], signal: AbortSignal) {
    const requestId = createId('edit');
    const { snapshot, result } = await this.telemetry.measure('agent.edit', (measurement) =>
      this.ask(requestId, () => this.channel.notify(ApplyEdit, { request: { ...request, requestId }, ...edit, skipped: [...edit.skipped], ...(this.telemetry.enabled && { carrier: measurement.carrier() }) }), 30_000, signal),
    );
    if (!snapshot || !result) throw new AppError('io_error', '화면이 고친 결과를 돌려주지 않았습니다');
    const [saved] = await this.snapshots.save(request.taskId, [snapshot]);
    return { result, snapshot: saved! };
  }

  private async ask(requestId: RequestId, send: () => void, timeoutMs: number, signal?: AbortSignal): Promise<Reply> {
    const reply = new Deferred<Reply>();
    this.waiting.set(requestId, reply);
    const timer = setTimeout(() => reply.reject(new AppError('timeout', '화면이 답하지 않습니다', { retryable: true })), timeoutMs);
    const stop = () => reply.reject(new AppError('cancelled', '멈췄습니다'));
    signal?.addEventListener('abort', stop, { once: true });
    try {
      send();
      return await reply.promise;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      this.waiting.delete(requestId);
    }
  }
}
registerSingleton(IAgentEditHostService, AgentEditHostService, [IWindowChannel, ISnapshotHostService, ITelemetryService]);

class AgentEditHost {
  constructor(..._services: unknown[]) {}
}
hostContributions.register('agentEdit', AgentEditHost, [IAgentEditHostService]);
