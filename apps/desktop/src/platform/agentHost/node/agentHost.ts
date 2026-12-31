import type { Addition, AgentId, ImageId, JobInfo, MarkAnswer, TaskId, TaskRequest } from 'contracts';
import { Deferred } from '../../../base/common/async';
import { onUnexpectedError } from '../../../base/common/event';
import { createId } from '../../../base/common/ids';
import { Disposable } from '../../../base/common/lifecycle';
import type { BackendLaunch } from '../../agentBackends/common/agentBackends';
import { toTraceLine, type TraceBody } from '../../agentTrace/common/agentTrace';
import { AppError } from '../../ipc/common/appError';
import type { IContractChannel } from '../../ipc/common/ipc';
import { AnswerQuestion } from '../../quickAsk/common/quickAsk';
import { AddMessage, AgentProgressed, AnswerMark, CancelAgent, InvokeAgent, RequestApproval, type HistoryMessage } from '../common/agentHost';
import type { AgentProvider, AgentSaying, AgentTask } from '../common/agentProvider';
import { AgentEnded, AgentQueued, AgentResult, AppendTrace, BeginHelper, ExecuteCommand, GetCommands, InspectBackend, LaunchBackend, LeaveSeat, NotifyAgent, ReadImage, ReportConnect, ReportUse, SignInAgentBackend, SignOutAgentBackend, StopAgent, TakeSeat, type ConnectSteps } from '../common/hostProtocol';

export const MAIN_AGENT: AgentId = 'main';
const RESULT_LENGTH = 200;

/** 답의 첫 줄. 제목·목록·굵게 같은 표시는 뗀다 */
export function firstLineOf(answer: string): string {
  const lines = answer.split('\n').map((line) => line.replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+\.\s+)+/, '').replace(/\*\*|__|`/g, '').trim());
  return lines.find((line) => /[\p{L}\p{N}]/u.test(line))?.slice(0, RESULT_LENGTH) ?? '';
}

/** 맡은 일 하나 */
class RunningTask implements AgentTask {
  readonly runId = createId('run');
  private readonly abort = new AbortController();
  private readonly helpers = new Map<AgentId, AbortController>();
  private seq = 0;
  private additions: Addition[] = [];
  private markAnswers: MarkAnswer[] = [];
  private readonly wakes = new Map<AgentId, JobInfo[]>();
  private waiting: Deferred<void> | null = null;
  private launched: BackendLaunch | null = null;
  /** 마지막 명령이나 물음 뒤에 한 말. 그 뒤로 말이 없으면 앞의 말이 남는다 */
  private lastText = '';
  private isNewText = true;
  trace: AgentTask['trace'] = null;

  constructor(
    readonly request: TaskRequest,
    readonly history: readonly HistoryMessage[],
    private readonly window: IContractChannel,
    private readonly host: IContractChannel,
  ) {}
  get signal(): AbortSignal {
    return this.abort.signal;
  }
  get backend(): BackendLaunch {
    if (!this.launched) throw new Error('아직 연결을 받지 않았습니다');
    return this.launched;
  }
  /** 고른 연결을 받는다. 고르지 않았으면 null */
  async launch(): Promise<BackendLaunch | null> {
    const { launch, trace } = await this.host.call(LaunchBackend, { taskId: this.request.taskId, runId: this.runId }, { signal: this.signal });
    if (launch && trace) this.trace = (body) => this.record(body, launch.secret);
    return (this.launched = launch);
  }

  async beginHelper(agentId: AgentId): Promise<void> {
    await this.host.call(BeginHelper, { taskId: this.request.taskId, agentId }, { signal: AbortSignal.any([this.signal, this.signalOf(agentId)]) });
  }
  signalOf(agentId: AgentId): AbortSignal {
    let abort = this.helpers.get(agentId);
    if (!abort) this.helpers.set(agentId, (abort = new AbortController()));
    return abort.signal;
  }
  /** 기다리는 동안 자리를 내놓는다. 자리를 내놓지 못해도 기다리기는 한다 */
  private async whileAway<T>(agentId: AgentId, question: string | null, work: () => Promise<T>): Promise<T> {
    const left = await this.host.call(LeaveSeat, { taskId: this.request.taskId, agentId, question }, { signal: this.signal }).catch(() => null);
    try {
      return await work();
    } finally {
      if (left) await this.host.call(TakeSeat, left, { signal: this.signal }).catch(() => undefined);
    }
  }

  async commands() {
    return (await this.host.call(GetCommands, { taskId: this.request.taskId }, { signal: this.signal })).commands;
  }
  async execute(command: string, input: Record<string, unknown>, { agentId = MAIN_AGENT, signal }: { agentId?: AgentId; signal?: AbortSignal } = {}) {
    if (agentId === MAIN_AGENT) this.isNewText = true;
    return (await this.host.call(ExecuteCommand, { taskId: this.request.taskId, agentId, command, input }, { signal: signal ? AbortSignal.any([this.signal, signal]) : this.signal })).output;
  }
  async image(imageId: ImageId) {
    return (await this.host.call(ReadImage, { taskId: this.request.taskId, imageId }, { signal: this.signal })).data;
  }
  say({ agentId = MAIN_AGENT, targets = [], ...saying }: AgentSaying): void {
    if (this.signal.aborted && saying.kind !== 'stopped') return;
    if (agentId === MAIN_AGENT && saying.kind === 'text' && saying.text) {
      this.lastText = this.isNewText && saying.text.trim() ? saying.text : this.lastText + saying.text;
      if (saying.text.trim()) this.isNewText = false;
    }
    this.window.notify(AgentProgressed, { progress: { ...saying, taskId: this.request.taskId, agentId, targets, seq: ++this.seq } });
  }
  use({ agentId = MAIN_AGENT, ...use }: Parameters<AgentTask['use']>[0]): void {
    this.host.notify(ReportUse, { use: { ...use, agentId, taskId: this.request.taskId, backendId: this.backend.backendId } });
  }
  connected(steps: ConnectSteps): void {
    this.host.notify(ReportConnect, { taskId: this.request.taskId, steps });
  }
  /** 남기지 못해도 하던 일은 그대로 한다 */
  private record(body: TraceBody, secret: string | null): void {
    try {
      this.host.notify(AppendTrace, { taskId: this.request.taskId, line: toTraceLine(body, secret) });
    } catch (error) {
      onUnexpectedError(error);
    }
  }
  fail(error: AppError): void {
    this.window.notify(AgentProgressed, { progress: { taskId: this.request.taskId, agentId: MAIN_AGENT, seq: ++this.seq, kind: 'failed', targets: [], error: error.toShape() } });
  }
  async requestApproval(ask: Parameters<AgentTask['requestApproval']>[0]) {
    this.isNewText = true;
    return (await this.whileAway(MAIN_AGENT, ask.text, () => this.window.call(RequestApproval, { ask: { ...ask, askId: createId('ask'), taskId: this.request.taskId } }, { signal: this.signal }))).answer;
  }

  get resultText(): string {
    return firstLineOf(this.lastText);
  }

  takeAdditions(): Addition[] {
    return this.additions.splice(0);
  }
  takeMarkAnswers(): MarkAnswer[] {
    return this.markAnswers.splice(0);
  }
  async nextWake({ agentId = MAIN_AGENT, signal }: { agentId?: AgentId; signal?: AbortSignal } = {}): Promise<{ job: JobInfo | null }> {
    const isReady = (this.wakes.get(agentId)?.length ?? 0) > 0 || (agentId === MAIN_AGENT && this.additions.length > 0);
    const wait = () => this.waitForWake(agentId, signal);
    return isReady ? wait() : this.whileAway(agentId, null, wait);
  }
  private async waitForWake(agentId: AgentId, signal: AbortSignal | undefined): Promise<{ job: JobInfo | null }> {
    const stop = signal ? AbortSignal.any([this.signal, signal]) : this.signal;
    for (;;) {
      if (stop.aborted) throw new AppError('cancelled', '멈췄습니다');
      const job = this.wakes.get(agentId)?.shift();
      if (job) return { job };
      if (agentId === MAIN_AGENT && this.additions.length > 0) return { job: null };
      const next = (this.waiting ??= new Deferred<void>());
      const onAbort = () => next.resolve();
      stop.addEventListener('abort', onAbort, { once: true });
      await next.promise;
      stop.removeEventListener('abort', onAbort);
      if (this.waiting === next) this.waiting = null;
    }
  }

  add(addition: Addition): void {
    this.additions.push(addition);
    this.wake();
  }
  answer(answer: MarkAnswer): void {
    this.markAnswers.push(answer);
  }
  notify(agentId: AgentId, job: JobInfo): void {
    // 같은 일의 소식은 마지막 것만 남긴다
    this.wakes.set(agentId, [...(this.wakes.get(agentId) ?? []).filter((old) => old.jobId !== job.jobId), job]);
    this.wake();
  }
  cancel(): void {
    this.abort.abort();
    this.wake();
  }
  stopAgent(agentId: AgentId): void {
    if (agentId === MAIN_AGENT) return this.cancel();
    this.signalOf(agentId);
    this.helpers.get(agentId)!.abort();
  }
  private wake(): void {
    this.waiting?.resolve();
    this.waiting = null;
  }
}

/** agent 본체. 맡은 일마다 고른 연결의 provider에게 돌리게 하고, 끝을 꼭 한 번 알린다 */
export class AgentHost extends Disposable {
  private readonly tasks = new Map<TaskId, RunningTask>();

  constructor(
    private readonly window: IContractChannel,
    private readonly host: IContractChannel,
    private readonly providerOf: (id: string) => AgentProvider | undefined,
  ) {
    super();
    this.register(
      window.handle(InvokeAgent, ({ request, history }) => {
        if (this.tasks.has(request.taskId)) throw new AppError('conflict', '이미 하고 있는 일입니다');
        const task = new RunningTask(request, history, window, host);
        this.tasks.set(request.taskId, task);
        void this.run(task);
        return { accepted: true };
      }),
    );
    this.register(window.handle(CancelAgent, ({ taskId }) => this.require(taskId).cancel()));
    this.register(window.handle(AddMessage, ({ taskId, addition }) => this.require(taskId).add(addition)));
    this.register(window.handle(AnswerMark, ({ taskId, answer }) => this.require(taskId).answer(answer)));
    this.register(
      host.handle(InspectBackend, async ({ launch }, { signal }) => {
        const provider = this.providerOf(launch.provider);
        if (!provider?.inspect) throw new AppError('not_found', '확인할 수 없는 연결입니다');
        return { report: await provider.inspect(launch, signal) };
      }),
    );
    this.register(
      host.handle(SignInAgentBackend, async ({ launch, methodId }, { signal }) => {
        const provider = this.providerOf(launch.provider);
        if (!provider?.signIn) throw new AppError('not_found', '로그인을 지원하지 않는 연결입니다');
        return { report: await provider.signIn(launch, methodId, signal) };
      }),
    );
    this.register(
      host.handle(SignOutAgentBackend, async ({ launch }, { signal }) => {
        const provider = this.providerOf(launch.provider);
        if (!provider?.signOut) throw new AppError('not_found', '로그아웃을 지원하지 않는 연결입니다');
        return { report: await provider.signOut(launch, signal) };
      }),
    );
    this.register(
      host.handle(AnswerQuestion, async ({ launch, ...question }, { signal }) => {
        const provider = this.providerOf(launch.provider);
        if (!provider?.answer) throw new AppError('not_found', '이 연결에는 짧게 물을 수 없습니다', { hint: '에이전트 설정에서 다른 연결을 골라 주세요' });
        return { answer: await provider.answer(launch, question, signal) };
      }),
    );
    this.register(host.on(StopAgent, ({ taskId, agentId }) => this.tasks.get(taskId)?.stopAgent(agentId)));
    this.register(host.on(AgentQueued, ({ taskId }) => this.tasks.get(taskId)?.say({ kind: 'thinking', text: '다른 에이전트들이 일하고 있어 차례를 기다립니다\n' })));
    this.register(host.on(NotifyAgent, ({ taskId, agentId, job }) => this.tasks.get(taskId)?.notify(agentId, job)));
  }

  private require(taskId: TaskId): RunningTask {
    const task = this.tasks.get(taskId);
    if (!task) throw new AppError('not_found', '맡지 않았거나 끝난 일입니다');
    return task;
  }
  private async run(task: RunningTask): Promise<void> {
    let failure: AppError | null = null;
    try {
      const launch = await task.launch();
      await ((launch && this.providerOf(launch.provider)) || notConnected).run(task);
    } catch (error) {
      failure = AppError.from(error);
      // 우리가 뜻하고 던진 것이 아니면 난 자리까지 로그에 남긴다. 대화에는 짧은 말만 보인다
      if (!(error instanceof AppError) && !task.signal.aborted) onUnexpectedError(error);
    }
    this.tasks.delete(task.request.taskId);
    // 한도에서 스스로 멈춘 것도 멈춤이다. 이어 할 수 있다
    const how = task.signal.aborted || failure?.code === 'cancelled' ? 'stopped' : failure ? 'failed' : 'done';
    const text = how === 'failed' ? failure!.message : how === 'done' ? task.resultText : '';
    if (text) this.host.notify(AgentResult, { taskId: task.request.taskId, runId: task.runId, text });
    if (failure && how === 'failed') task.fail(failure);
    else task.say({ kind: how });
    this.host.notify(AgentEnded, { taskId: task.request.taskId, runId: task.runId, how });
  }

  override dispose(): void {
    for (const task of this.tasks.values()) task.cancel();
    super.dispose();
  }
}

/** 아직 에이전트를 잇지 않았을 때. 까닭을 알린다 */
const notConnected: AgentProvider = {
  id: 'none',
  run: async () => {
    throw new AppError('not_found', '에이전트가 아직 연결되지 않았습니다', { hint: '에이전트 설정에서 연결을 골라 주세요. 문서를 쓰고, 찾고, 버전을 저장하는 일은 그대로 할 수 있습니다' });
  },
};
