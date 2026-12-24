import { createProcessHost, type ProcessHost } from 'process-host';
import { Emitter, onUnexpectedError } from '../../../base/common/event';
import { Disposable, toDisposable } from '../../../base/common/lifecycle';
import { ICommandGate } from '../../agentTasks/node/commandGate';
import { ITaskHostService } from '../../agentTasks/common/agentTasks';
import { IEnvironmentService } from '../../environment/common/environment';
import { hostContributions } from '../../instantiation/common/contributions';
import { AppError } from '../../ipc/common/appError';
import { IAgentRelay } from '../../ipc/common/channels';
import { ContractPeer, type IpcMessage } from '../../ipc/common/ipc';
import { IJobHostService } from '../../jobs/common/jobs';
import { ILogService } from '../../log/common/log';
import { IUtilityProcess } from '../../utilityProcess/node/utilityProcess';
import { ExecuteCommand, GetCommands, NotifyAgent } from '../common/hostProtocol';
import { AGENT_MESSAGE, type AgentEnvelope } from './agentHostWorker';

/**
 * agent 본체를 띄우고 말을 전한다. 처음 맡길 때 띄우므로 앱은 늦게 켜지지 않는다.
 * 죽으면 하던 일을 「끊김」으로 적고, 기다리던 부탁은 실패로 답한다
 */
class AgentHostStarter extends Disposable {
  private readonly process: ProcessHost;
  private readonly fromAgent = this.register(new Emitter<IpcMessage>());
  /** 화면이 부탁하고 아직 답을 못 받은 것 */
  private readonly asked = new Set<number>();
  private connected: Promise<void> | null = null;
  /** 보내는 차례를 지킨다 */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    processes: IUtilityProcess,
    private readonly relay: IAgentRelay,
    gate: ICommandGate,
    private readonly tasks: ITaskHostService,
    jobs: IJobHostService,
    private readonly environment: IEnvironmentService,
    log: ILogService,
  ) {
    super();
    this.process = createProcessHost({ launch: processes.launcher('agentHost'), startTimeoutMs: 30_000, requestTimeoutMs: 30_000 });
    this.register(toDisposable(() => void this.process.stop().catch(onUnexpectedError)));
    const peer = this.register(new ContractPeer({ send: (message) => this.post('workbench', message), onMessage: this.fromAgent.event }));

    this.process.onNotification((method, params) => {
      if (method !== AGENT_MESSAGE) return;
      const { peer: to, message } = params as AgentEnvelope;
      if (to === 'workbench') return this.fromAgent.fire(message);
      if (message.type === 'response') this.asked.delete(message.id);
      this.relay.send(message);
    });
    this.process.onStatusChange(({ state, lastError }) => {
      if (state === 'running' || state === 'starting' || !this.connected) return;
      this.connected = null;
      if (state !== 'stopping' && state !== 'stopped') log.error('agent 본체가 끝났습니다', lastError);
      peer.disconnected('agent 본체가 끝났습니다');
      for (const id of this.asked) this.refuse(id, new AppError('io_error', '에이전트가 갑자기 끝났습니다', { retryable: true }));
      this.asked.clear();
      void this.tasks.cutAll().catch(onUnexpectedError);
    });

    this.register(
      relay.onMessage((message) => {
        if (message.type === 'request') this.asked.add(message.id);
        this.post('window', message);
      }),
    );
    this.register(peer.handle(ExecuteCommand, async (request, { signal }) => ({ output: await gate.execute(request, signal) })));
    this.register(peer.handle(GetCommands, ({ taskId }) => ({ commands: gate.list(taskId) })));
    this.register(
      jobs.onDidChange(({ job, owner }) => {
        // 하는 중의 잦은 바뀜으로는 깨우지 않는다
        if (owner && this.connected && (job.needs !== null || !['queued', 'running'].includes(job.status))) peer.notify(NotifyAgent, { ...owner, job });
      }),
    );
  }

  private connect(): Promise<void> {
    this.connected ??= (async () => {
      await this.process.start();
      await this.process.request('connect', { provider: this.environment.agentProvider });
    })();
    return this.connected;
  }
  private post(peer: AgentEnvelope['peer'], message: IpcMessage): void {
    this.queue = this.queue.then(async () => {
      try {
        await this.connect();
        await this.process.request(AGENT_MESSAGE, { peer, message } satisfies AgentEnvelope);
      } catch (error) {
        this.connected = null;
        if (peer === 'window' && message.type === 'request' && this.asked.delete(message.id)) this.refuse(message.id, new AppError('io_error', '에이전트를 켜지 못했습니다', { cause: error, retryable: true }));
      }
    });
  }
  private refuse(id: number, error: AppError): void {
    this.relay.send({ type: 'response', id, error: error.toShape() });
  }
}
hostContributions.register('agentHost', AgentHostStarter, [IUtilityProcess, IAgentRelay, ICommandGate, ITaskHostService, IJobHostService, IEnvironmentService, ILogService]);
