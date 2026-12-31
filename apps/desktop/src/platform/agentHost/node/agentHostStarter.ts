import type { TaskId } from 'contracts';
import { createProcessHost, type ProcessHost } from 'process-host';
import { Emitter, onUnexpectedError } from '../../../base/common/event';
import { Disposable, toDisposable } from '../../../base/common/lifecycle';
import { CheckBackend, IAgentBackendHostService, SignInBackend, SignOutBackend } from '../../agentBackends/common/agentBackends';
import { IAgentTraceHostService } from '../../agentTrace/common/agentTrace';
import { IAgentRunHostService } from '../../agentRuns/common/agentRuns';
import { ICommandGate } from '../../agentTasks/node/commandGate';
import { ITaskHostService } from '../../agentTasks/common/agentTasks';
import { IRunClock } from '../../agentTasks/common/runClock';
import { IImageHostService } from '../../images/common/images';
import { hostContributions } from '../../instantiation/common/contributions';
import { AppError } from '../../ipc/common/appError';
import { IAgentRelay, IWindowChannel } from '../../ipc/common/channels';
import { ContractPeer, type IpcMessage } from '../../ipc/common/ipc';
import { IJobHostService } from '../../jobs/common/jobs';
import { ILogService } from '../../log/common/log';
import { fromErrorText, type ErrorText } from '../../log/common/windowErrors';
import { ITaskPipeline } from '../../pipeline/common/taskPipeline';
import { AnswerQuestion, AskModel } from '../../quickAsk/common/quickAsk';
import { agentFlow, ITelemetryService } from '../../telemetry/common/telemetry';
import { IUtilityProcess } from '../../utilityProcess/node/utilityProcess';
import { AgentEnded, AgentQueued, AgentResult, AppendTrace, BeginHelper, ExecuteCommand, GetCommands, InspectBackend, LaunchBackend, LeaveSeat, NotifyAgent, ReadImage, ReportConnect, ReportUse, SignInAgentBackend, SignOutAgentBackend, StopAgent, TakeSeat } from '../common/hostProtocol';
import { AGENT_ERROR, AGENT_MESSAGE, type AgentEnvelope } from './agentHostWorker';

/** 로그인 창을 띄우는 에이전트도 있어 넉넉히 기다린다 */
const CHECK_TIMEOUT = 60_000;
const ANSWER_TIMEOUT = 110_000;
/** 모델은 큰 그림을 어차피 줄여서 본다 */
const SEEN_WIDTH = 1_024;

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
    backends: IAgentBackendHostService,
    window: IWindowChannel,
    log: ILogService,
    traces: IAgentTraceHostService,
    pipeline: ITaskPipeline,
    runs: IAgentRunHostService,
    telemetry: ITelemetryService,
    images: IImageHostService,
    clock: IRunClock,
  ) {
    super();
    this.process = createProcessHost({ launch: processes.launcher('agentHost'), startTimeoutMs: 30_000, requestTimeoutMs: 30_000 });
    this.register(toDisposable(() => void this.process.stop().catch(onUnexpectedError)));
    const peer = this.register(new ContractPeer({ send: (message) => this.post('workbench', message), onMessage: this.fromAgent.event }));

    this.process.onNotification((method, params) => {
      if (method === AGENT_ERROR) return onUnexpectedError(fromErrorText(params as ErrorText));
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
    this.register(
      peer.handle(ReadImage, async ({ taskId, imageId }) => {
        tasks.requireRunning(taskId);
        return { data: Buffer.from(await images.read(imageId, SEEN_WIDTH)).toString('base64') };
      }),
    );
    this.register(peer.handle(GetCommands, ({ taskId }) => ({ commands: gate.list(taskId) })));
    this.register(
      peer.handle(LaunchBackend, async ({ taskId, runId }, { signal }) => {
        await runs.begin(taskId, { runId, signal, onQueued: () => peer.notify(AgentQueued, { taskId }) });
        return { launch: await backends.launch(taskId), trace: traces.enabled };
      }),
    );
    this.register(peer.on(AgentResult, ({ taskId, runId, text }) => runs.setResult(taskId, runId, text)));
    this.register(peer.on(AgentEnded, ({ taskId, runId, how }) => void (runs.isCurrent(taskId, runId) && tasks.finish(taskId, how).catch(onUnexpectedError))));
    this.register(runs.onDidRequestStop((which) => void (this.connected && peer.notify(StopAgent, which))));
    this.register(peer.handle(BeginHelper, ({ taskId, agentId }) => runs.beginHelper(taskId, agentId)));
    /** 도구 밖에서 사람에게 묻고 기다리는 것 */
    const asking = new Map<string, { taskId: TaskId; from: number }>();
    this.register(
      peer.handle(LeaveSeat, ({ taskId, agentId, question }) => {
        const token = runs.leave(taskId, agentId, question === null ? { doing: '맡긴 일을 기다리는 중' } : { question });
        if (telemetry.enabled && question !== null) asking.set(token, { taskId, from: Date.now() });
        return { token };
      }),
    );
    this.register(
      peer.handle(TakeSeat, ({ token }) => {
        const asked = asking.get(token);
        if (asked) clock.add(asked.taskId, { kind: 'asking', from: asked.from, to: Date.now() });
        asking.delete(token);
        return runs.comeBack(token);
      }),
    );
    this.register(tasks.onDidEnd(({ taskId }) => asking.forEach((asked, token) => asked.taskId === taskId && asking.delete(token))));
    this.register(
      peer.on(ReportConnect, ({ taskId, steps }) => {
        const { launch = 0, greet = 0, session = 0 } = steps;
        const to = Date.now();
        const from = to - launch - greet - session;
        clock.add(taskId, { kind: 'connect', from, to });
        telemetry.flows.within(agentFlow(taskId)).start('agent.connect', { at: from, attributes: { launch_ms: launch, greet_ms: greet, session_ms: session } }).end();
      }),
    );
    this.register(peer.on(AppendTrace, ({ taskId, line }) => traces.append(taskId, line)));
    this.register(peer.on(ReportUse, ({ use }) => void backends.use(use).catch(onUnexpectedError)));
    this.register(
      window.handle(CheckBackend, async ({ id }, { signal }) => {
        const launch = await backends.prepare(id, 'check');
        try {
          const { report } = await peer.call(InspectBackend, { launch }, { signal, timeoutMs: CHECK_TIMEOUT });
          return { state: await backends.checked(id, { ok: true, report }) };
        } catch (error) {
          const { message, hint } = AppError.from(error);
          return { state: await backends.checked(id, { ok: false, message: hint ? `${message}. ${hint}` : message }) };
        }
      }),
    );
    this.register(
      window.handle(SignInBackend, async ({ id, methodId }, { signal }) => {
        const launch = await backends.prepare(id, 'check');
        const { report } = await peer.call(SignInAgentBackend, { launch, methodId }, { signal, timeoutMs: CHECK_TIMEOUT * 2 });
        return { state: await backends.checked(id, { ok: true, report }) };
      }),
    );
    this.register(
      window.handle(SignOutBackend, async ({ id }, { signal }) => {
        const launch = await backends.prepare(id, 'check');
        const { report } = await peer.call(SignOutAgentBackend, { launch }, { signal, timeoutMs: CHECK_TIMEOUT });
        return { state: await backends.checked(id, { ok: true, report }) };
      }),
    );
    this.register(
      window.handle(AskModel, async ({ feature, ...question }, { signal }) => {
        await pipeline.enter({ feature });
        const launch = await backends.current();
        if (!launch) throw new AppError('needs_login', '에이전트가 아직 연결되지 않았습니다', { hint: '에이전트 설정에서 연결을 골라 주세요' });
        // 물은 말과 답은 남기지 않는다. 어느 기능이 얼마나 기다리고 썼는지만 적는다
        const { answer } = await telemetry.measure('agent.ask', { attributes: { feature, backend: launch.backendId, model: launch.model } }, async (asking) => {
          const answered = await peer.call(AnswerQuestion, { launch, ...question }, { signal, timeoutMs: ANSWER_TIMEOUT });
          const { tokens, cost, durationMs } = answered.answer;
          asking.set({ model_ms: durationMs, input_tokens: tokens?.input, output_tokens: tokens?.output, cached_tokens: tokens?.cached, reasoning_tokens: tokens?.reasoning, cost });
          return answered;
        });
        void backends.count(launch.backendId, answer).catch(onUnexpectedError);
        return { text: answer.text };
      }),
    );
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
      await this.process.request('connect', {});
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
hostContributions.register('agentHost', AgentHostStarter, [IUtilityProcess, IAgentRelay, ICommandGate, ITaskHostService, IJobHostService, IAgentBackendHostService, IWindowChannel, ILogService, IAgentTraceHostService, ITaskPipeline, IAgentRunHostService, ITelemetryService, IImageHostService, IRunClock]);
