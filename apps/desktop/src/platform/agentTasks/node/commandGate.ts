import type { Activity, AgentId, Ask, CommandInfo, TaskId, Uri } from 'contracts';
import type { Measurement } from 'telemetry';
import { z } from 'zod';
import { onUnexpectedError } from '../../../base/common/event';
import { createId } from '../../../base/common/ids';
import { registerSingleton } from '../../instantiation/common/extensions';
import { createServiceIdentifier, IInstantiationService } from '../../instantiation/common/instantiation';
import { IAgentRunHostService } from '../../agentRuns/common/agentRuns';
import { AppError } from '../../ipc/common/appError';
import { IRequestPipeline, type RequestLine } from '../../pipeline/common/requestPipeline';
import { agentFlow, ITelemetryService } from '../../telemetry/common/telemetry';
import { agentOf, GRANT, IActivityHostService, IApprovalHostService, ITaskHostService, type TaskState } from '../common/agentTasks';
import { getAgentTool, getAgentTools, toCommandInfo, type AgentTool, type ToolCall, type ToolProgress } from '../common/agentTool';
import { ToolScope } from '../common/toolScope';
import { IRunClock } from '../common/runClock';
import { addToTool, tallyTool } from './toolTally';

export const ICommandGate = createServiceIdentifier<ICommandGate>('commandGate');
export interface ICommandGate {
  /** 그 일의 권한에 맞는 것만 */
  list(taskId: TaskId): CommandInfo[];
  execute(request: { taskId: TaskId; agentId: AgentId; command: string; input: unknown }, signal?: AbortSignal): Promise<Record<string, unknown>>;
}

/** 도구를 부른 때의 사정 */
interface ToolRequest {
  readonly tool: AgentTool;
  readonly task: TaskState;
  /** 일을 나눠 맡은 보조인지 */
  readonly isHelper: boolean;
}
/** 에이전트에게만 거는 단계. 로그인, 팀 규칙, 요금제 뒤에 선다. 막을 까닭이 없으면 null */
const AGENT_RULES: readonly { name: string; refuse: (request: ToolRequest) => string | null }[] = [
  { name: 'helper', refuse: ({ tool, isHelper }) => (tool.access === 'edit' && isHelper ? '보조는 문서와 파일을 고칠 수 없습니다. 찾은 것을 맡긴 쪽에 돌려주세요' : null) },
  { name: 'permission', refuse: ({ tool, task }) => (tool.access === 'edit' && task.run.request.permission === 'read_only' ? '읽기만 허락받았습니다' : null) },
  { name: 'web', refuse: ({ tool, task }) => (tool.access === 'web' && task.run.request.scope.web === 'off' ? '이 일에서는 웹을 볼 수 없습니다. 사람이 입력창 위의 「웹」에서 껐습니다' : null) },
];
const describeIssues = (error: z.ZodError) => error.issues.map((issue) => `${issue.path.map(String).join('.') || '(전체)'} ${issue.message}`).join(', ');

/** 모델이 쓰거나 읽는 글의 크기. 글은 남기지 않는다 */
const sizeOf = (value: unknown): number => JSON.stringify(value)?.length ?? 0;

/** 에이전트가 부른 command를 검사하고, 실행하고, 기록하는 한 곳 */
class CommandGate implements ICommandGate {
  private readonly created = new Map<TaskId, Set<Uri>>();
  private readonly line: RequestLine<ToolRequest>;

  constructor(
    private readonly services: IInstantiationService,
    private readonly tasks: ITaskHostService,
    private readonly activities: IActivityHostService,
    private readonly approvals: IApprovalHostService,
    private readonly telemetry: ITelemetryService,
    private readonly requests: IRequestPipeline,
    private readonly runs: IAgentRunHostService,
    private readonly clock: IRunClock,
  ) {
    this.tasks.onDidEnd(({ taskId }) => void this.created.delete(taskId));
    this.line = requests.open<ToolRequest>(
      'tool',
      AGENT_RULES.map(({ name, refuse }) => ({
        name,
        run: (request, { deny }) => {
          const message = refuse(request);
          if (message !== null) deny({ code: `agent.${name}`, message });
        },
      })),
    );
  }

  list(taskId: TaskId): CommandInfo[] {
    const task = this.tasks.requireRunning(taskId);
    return getAgentTools()
      .filter((tool) => AGENT_RULES.every(({ refuse }) => refuse({ tool, task, isHelper: false }) === null) && (!tool.feature || this.requests.allows(tool.feature)))
      .map(toCommandInfo);
  }

  /** 부른 도구마다 걸린 시간, 실패, 주고받은 크기를 남긴다. 사람의 답을 기다린 몫은 `asking_ms`로 따로 적는다 */
  execute(request: { taskId: TaskId; agentId: AgentId; command: string; input: unknown }, signal?: AbortSignal): Promise<Record<string, unknown>> {
    const name = getAgentTool(request.command) ? request.command : 'unknown';
    return this.telemetry.flows.within(agentFlow(request.taskId)).measure(`agent.tool.${name}`, async (measurement) => {
      if (!this.telemetry.enabled) return this.run(request, signal);
      const tally = new Map<string, number>();
      const from = Date.now();
      measurement.set({ input_chars: sizeOf(request.input) });
      try {
        const output = await tallyTool(tally, () => this.run(request, signal, measurement));
        measurement.set({ output_chars: sizeOf(output) });
        return output;
      } catch (error) {
        measurement.set({ error_code: AppError.from(error).code });
        throw error;
      } finally {
        this.clock.add(request.taskId, { kind: 'tool', from, to: Date.now() });
        measurement.set(Object.fromEntries([...tally].map(([name, amount]) => [name, Number(amount.toFixed(2))])));
      }
    });
  }

  private async measureAnswer<T>(taskId: TaskId, answered: Promise<T>): Promise<T> {
    if (!this.telemetry.enabled) return answered;
    const from = Date.now();
    try {
      return await answered;
    } finally {
      const to = Date.now();
      this.clock.add(taskId, { kind: 'asking', from, to });
      addToTool({ asking_ms: to - from, asked: 1 });
    }
  }

  private async run({ taskId, agentId, command, input }: { taskId: TaskId; agentId: AgentId; command: string; input: unknown }, signal?: AbortSignal, measurement?: Measurement): Promise<Record<string, unknown>> {
    const state = this.tasks.requireRunning(taskId);
    const agent = agentOf(state, agentId);
    if (!agent) throw new AppError('denied', '이 일에 없는 에이전트입니다');
    const tool = getAgentTool(command);
    if (!tool) throw new AppError('not_found', `없는 command입니다: ${command}`);
    const parsed = z.object(tool.input).safeParse(input);
    if (!parsed.success) throw new AppError('invalid', `받는 값이 맞지 않습니다: ${describeIssues(parsed.error)}`);
    if (measurement && tool.gauge) measurement.set(tool.gauge(parsed.data));

    const stop = AbortSignal.any([this.tasks.signalOf(taskId), ...(signal ? [signal] : [])]);
    let row: Omit<Activity, 'seq' | 'at'> = {
      callId: createId('call'),
      parentCallId: null,
      taskId,
      agentId,
      command,
      stage: null,
      target: tool.target?.(parsed.data) ?? null,
      status: 'running',
      done: null,
      total: null,
      text: typeof tool.say.doing === 'string' ? tool.say.doing : tool.say.doing(parsed.data),
      items: [],
      ask: null,
      reason: null,
    };
    const publish = (change: Partial<typeof row>) => {
      row = { ...row, ...change };
      if (tool.quiet) return Promise.resolve();
      if (row.text) this.runs.report(taskId, agentId, row.text);
      return this.activities.publish(row);
    };
    let finish: Parameters<ToolCall['finishAs']> | null = null;
    const created = this.created.get(taskId) ?? new Set<Uri>();
    this.created.set(taskId, created);
    const call: ToolCall = {
      taskId,
      agentId,
      callId: row.callId,
      signal: stop,
      get state() {
        return state;
      },
      scope: new ToolScope(state.run.request, state.excluded, agent.parentId !== null, created),
      report: (progress: ToolProgress) => void publish(progress).catch(onUnexpectedError),
      rest: (doing, work) => this.runs.rest(taskId, agentId, { doing }, work),
      finishAs: (...given) => void (finish = given),
      markCreated: (uri) => void created.add(uri),
      ask: async (given, subject) => {
        const ask: Ask = { ...given, askId: createId('ask'), taskId };
        const answered = this.approvals.waitFor(ask, subject ?? null, stop);
        await publish({ status: 'asking', ask });
        // 사람을 기다리는 동안에는 다른 에이전트가 일한다
        const answer = await this.runs.rest(taskId, agentId, { question: ask.text }, () => this.measureAnswer(taskId, answered));
        await publish({ status: 'running', ask: null });
        return answer;
      },
      requireGrant: async (subject, { text, why, canAlways = true, everyTime = false }) => {
        if (!everyTime && (state.run.request.allowed.includes(subject) || (await this.approvals.isGranted(taskId, subject)))) return;
        const { choiceIds, skipped } = await call.ask(
          {
            kind: 'permission',
            text,
            why,
            allowText: false,
            choices: [
              { id: GRANT.once, label: '이번만', detail: '', recommended: true },
              ...(everyTime ? [] : [{ id: GRANT.task, label: '이 일이 끝날 때까지', detail: '', recommended: false }]),
              ...(canAlways && !everyTime ? [{ id: GRANT.always, label: '항상 허용', detail: '다음부터 묻지 않습니다', recommended: false }] : []),
              { id: GRANT.deny, label: '안 됨', detail: '', recommended: false },
            ],
          },
          subject,
        );
        if (skipped || choiceIds.length === 0 || choiceIds.includes(GRANT.deny)) throw new AppError('denied', '사람이 허락하지 않았습니다', { hint: '다른 방법으로 하거나, 못 했다고 알리세요' });
      },
    };

    await publish({});
    try {
      const output = await this.line.run(
        { name: command, from: 'agent', feature: tool.feature ?? null, input: parsed.data, tool, task: state, isHelper: agent.parentId !== null },
        async () => z.object(tool.output).parse(await this.services.invoke((accessor) => tool.run(accessor, parsed.data, call))),
        { signal: stop, origin: measurement },
      );
      const [status = 'done', reason = null] = finish ?? [];
      await publish({ status, reason, stage: null, ask: null, text: typeof tool.say.done === 'string' ? tool.say.done : tool.say.done(output, parsed.data) });
      return output;
    } catch (error) {
      const failure = stop.aborted ? new AppError('cancelled', '멈췄습니다') : error instanceof z.ZodError ? new AppError('invalid', `돌려주는 값이 맞지 않습니다: ${describeIssues(error)}`) : AppError.from(error);
      // 실패는 늦더라도 꼭 알린다
      await publish({ status: failure.code === 'cancelled' ? 'cancelled' : 'blocked', reason: failure.message, ask: null }).catch(onUnexpectedError);
      throw failure;
    }
  }
}
registerSingleton(ICommandGate, CommandGate, [IInstantiationService, ITaskHostService, IActivityHostService, IApprovalHostService, ITelemetryService, IRequestPipeline, IAgentRunHostService, IRunClock]);
