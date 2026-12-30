import { TaskError, type JobView, type Output, type RunContext, type TaskKind } from 'background-tasks';
import type { AgentId, AgentInfo, TaskId } from 'contracts';
import { z } from 'zod';
import { Deferred } from '../../../base/common/async';
import { Emitter, onUnexpectedError } from '../../../base/common/event';
import { createId } from '../../../base/common/ids';
import { Disposable } from '../../../base/common/lifecycle';
import { ITaskHostService } from '../../agentTasks/common/agentTasks';
import { IBackgroundTasksHostService } from '../../backgroundTasks/common/backgroundTasks';
import { registerSingleton } from '../../instantiation/common/extensions';
import { AppError } from '../../ipc/common/appError';
import { AGENT_HELPER, AGENT_RUN, IAgentRunHostService, type RestReason, type RunEnd } from '../common/agentRuns';

const MAIN: AgentId = 'main';
const TITLE_LENGTH = 60;
/** 이만큼 기다려도 차례가 오지 않으면 줄을 섰다고 알린다 */
const QUEUED_MS = 300;
const RunInput = z.object({ runId: z.string(), label: z.string(), sessionId: z.string().nullable().default(null) });
type RunInput = z.infer<typeof RunInput>;

interface Run {
  readonly runId: string;
  readonly taskId: TaskId;
  readonly agentId: AgentId;
  jobId: string | null;
  /** 자리를 잡은 뒤에만 있다 */
  context: RunContext | null;
  readonly entered: Deferred<void>;
  readonly ended: Deferred<{ how: RunEnd; summary: string }>;
  isOver: boolean;
  /** 끝나기 앞에 받은 답의 첫 줄이나 실패한 까닭 */
  result: string;
  isAsking: boolean;
  /** 맡긴 쪽이 이 보조를 기다리는 것 */
  waitedBy: Promise<void> | null;
}

const keyOf = (taskId: TaskId, agentId: AgentId) => `${taskId}/${agentId}`;
const ignore = () => undefined;
const cancelled = () => new AppError('cancelled', '멈췄습니다');
const firstLine = (text: string) => text.split('\n').map((line) => line.trim()).find(Boolean)?.slice(0, TITLE_LENGTH) ?? '에이전트';

class AgentRunHostService extends Disposable implements IAgentRunHostService {
  private readonly stopping = this.register(new Emitter<{ taskId: TaskId; agentId: AgentId }>());
  readonly onDidRequestStop = this.stopping.event;
  private readonly runs = new Map<string, Run>();
  /** 지금 하는 것만. 끝나면 빠진다 */
  private readonly current = new Map<string, Run>();
  private readonly away = new Map<string, { taskId: TaskId; done: Deferred<void>; back: Promise<void> }>();

  constructor(
    private readonly tasks: ITaskHostService,
    private readonly background: IBackgroundTasksHostService,
  ) {
    super();
    for (const [name, label] of [[AGENT_RUN, '대화'], [AGENT_HELPER, '보조']] as const) background.registerKind(this.kind(name, label), { endsItself: true, sessionOf: (input) => RunInput.parse(input).sessionId });
    this.register(background.onDidFinish((job) => this.settled(job)));
    this.register(
      tasks.onDidEnd(({ taskId, how }) => {
        for (const run of [...this.current.values()]) if (run.taskId === taskId) this.end(run, how, how === 'stopped' || how === 'cut' ? '' : run.result || (how === 'done' ? '답을 마쳤습니다' : ''));
        for (const [token, { done }] of [...this.away].filter(([, each]) => each.taskId === taskId)) {
          this.away.delete(token);
          done.resolve();
        }
      }),
    );
  }

  /** 실제로 도는 곳은 agent 본체다. 여기서는 자리를 잡고 끝나기를 기다린다 */
  private kind(name: string, label: string): TaskKind<RunInput, RunInput> {
    return {
      name,
      label,
      parse: (input) => RunInput.parse(input),
      split: (input) => [{ key: input.runId, label: input.label, input }],
      uses: ['model'],
      // 이어 하기는 대화에서 사람이 고른다
      afterRestart: 'mark',
      run: ({ runId }, context) => this.run(runId, context),
    };
  }
  private async run(runId: string, context: RunContext): Promise<Output> {
    const run = this.runs.get(runId);
    if (!run) throw new TaskError('agent_gone', '이미 끝난 일입니다');
    run.context = context;
    run.entered.resolve();
    const closed = new Deferred<never>();
    const onAbort = () => {
      const { reason } = context.signal as { reason: unknown };
      // 앱을 닫는 중이면 기다리지 않는다
      if (reason instanceof TaskError && reason.code === 'closed') closed.reject(reason);
      else if (!run.isOver) this.stopping.fire({ taskId: run.taskId, agentId: run.agentId });
    };
    context.signal.addEventListener('abort', onAbort, { once: true });
    if (context.signal.aborted) onAbort();
    try {
      const { how, summary } = await Promise.race([run.ended.promise, closed.promise]);
      if (how === 'done') return { summary: summary || '끝났습니다' };
      if (how === 'cut') throw new TaskError('agent_gone', '에이전트가 갑자기 꺼졌습니다');
      throw new TaskError(how === 'stopped' ? 'stopped' : 'agent_failed', summary || (how === 'stopped' ? '멈췄습니다' : '끝까지 하지 못했습니다. 까닭은 대화에 있습니다'));
    } finally {
      context.signal.removeEventListener('abort', onAbort);
      run.context = null;
    }
  }

  private create(taskId: TaskId, agentId: AgentId, runId: string): Run {
    const run: Run = { runId, taskId, agentId, jobId: null, context: null, entered: new Deferred(), ended: new Deferred(), isOver: false, result: '', isAsking: false, waitedBy: null };
    // 아무도 기다리지 않을 때 멈춰도 받는 곳 없는 실패가 되지 않게 한다
    run.entered.promise.catch(ignore);
    this.runs.set(runId, run);
    this.current.set(keyOf(taskId, agentId), run);
    return run;
  }
  private async submit(run: Run, start: () => Promise<JobView>): Promise<void> {
    try {
      run.jobId = (await start()).id;
    } catch (error) {
      this.runs.delete(run.runId);
      this.end(run, 'failed', '');
      throw error;
    }
    // 맡기는 사이에 끝났다
    if (run.isOver) this.stop(run);
  }
  private stop({ jobId }: Run): void {
    if (jobId !== null) void this.background.stop(jobId).catch(onUnexpectedError);
  }
  private end(run: Run, how: RunEnd, summary: string): void {
    if (run.isOver) return;
    run.isOver = true;
    const key = keyOf(run.taskId, run.agentId);
    if (this.current.get(key) === run) this.current.delete(key);
    // 차례를 기다리던 것이면 줄에서 뺀다
    if (how === 'stopped' || (run.context === null && how !== 'done')) this.stop(run);
    run.ended.resolve({ how, summary });
    run.entered.reject(cancelled());
  }
  /** 차례가 오기 전에 「작업」에서 멈춘 것도 여기로 온다 */
  private settled({ id }: JobView): void {
    const run = [...this.runs.values()].find(({ jobId }) => jobId === id);
    if (!run) return;
    this.runs.delete(run.runId);
    if (run.isOver) return;
    this.stopping.fire({ taskId: run.taskId, agentId: run.agentId });
    this.end(run, 'stopped', '');
  }

  async begin(taskId: TaskId, { runId, signal, onQueued }: { runId: string; signal: AbortSignal; onQueued: () => void }): Promise<void> {
    const { run: { request } } = this.tasks.requireRunning(taskId);
    const run = this.create(taskId, MAIN, runId);
    const onAbort = () => this.end(run, 'stopped', '');
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) onAbort();
    const input: RunInput = { runId, label: '에이전트', sessionId: request.conversationId };
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await this.submit(run, () => this.background.submit({ kind: AGENT_RUN, title: firstLine(request.prompt), owner: taskId, input }));
      timer = setTimeout(onQueued, QUEUED_MS);
      await run.entered.promise;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
    }
  }
  isCurrent(taskId: TaskId, runId: string): boolean {
    return this.current.get(keyOf(taskId, MAIN))?.runId === runId;
  }

  setResult(taskId: TaskId, runId: string, text: string): void {
    const run = this.current.get(keyOf(taskId, MAIN));
    if (run?.runId === runId) run.result = text;
  }

  async addHelper(taskId: TaskId, { agentId, name }: AgentInfo, goal: string): Promise<void> {
    const main = this.current.get(keyOf(taskId, MAIN));
    const run = this.create(taskId, agentId, createId('run'));
    const request = { kind: AGENT_HELPER, title: `${name} · ${firstLine(goal)}`, input: { runId: run.runId, label: name, sessionId: this.tasks.requireRunning(taskId).run.request.conversationId } satisfies RunInput };
    // 맡긴 쪽에 딸린 것으로 둔다. 맡긴 쪽이 멈추면 함께 멈춘다
    await this.submit(run, () => main?.context?.submit(request) ?? this.background.submit({ ...request, owner: taskId }));
  }
  async beginHelper(taskId: TaskId, agentId: AgentId): Promise<void> {
    const run = this.current.get(keyOf(taskId, agentId));
    if (!run) throw cancelled();
    run.waitedBy ??= this.rest(taskId, MAIN, { doing: '보조를 기다리는 중' }, () => run.ended.promise).then(ignore, ignore);
    await run.entered.promise;
  }
  async endHelper(taskId: TaskId, agentId: AgentId, how: RunEnd, summary: string): Promise<void> {
    const run = this.current.get(keyOf(taskId, agentId));
    if (!run) return;
    this.end(run, how, summary);
    await run.waitedBy;
  }

  async rest<T>(taskId: TaskId, agentId: AgentId, reason: RestReason, work: () => Promise<T>): Promise<T> {
    const run = this.current.get(keyOf(taskId, agentId));
    const context = run?.context;
    if (!run || !context || context.signal.aborted) return work();
    if (!('question' in reason) || run.isAsking) return context.rest(work, 'doing' in reason ? reason.doing : '사람의 답을 기다리는 중');
    run.isAsking = true;
    // 답은 대화에서 받는다. 여기서는 묻고 있다는 것만 보인다
    const asking = context.ask(reason.question).then(ignore, ignore);
    try {
      return await work();
    } finally {
      this.background.answer(context.itemId, null);
      run.isAsking = false;
      await asking;
    }
  }
  leave(taskId: TaskId, agentId: AgentId, reason: RestReason): string {
    const token = createId('rest');
    const done = new Deferred<void>();
    this.away.set(token, { taskId, done, back: this.rest(taskId, agentId, reason, () => done.promise).catch(ignore) });
    return token;
  }
  async comeBack(token: string): Promise<void> {
    const away = this.away.get(token);
    if (!away) return;
    this.away.delete(token);
    away.done.resolve();
    await away.back;
  }
  report(taskId: TaskId, agentId: AgentId, doing: string): void {
    this.current.get(keyOf(taskId, agentId))?.context?.report({ doing });
  }
}
registerSingleton(IAgentRunHostService, AgentRunHostService, [ITaskHostService, IBackgroundTasksHostService]);
