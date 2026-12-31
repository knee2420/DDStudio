import { compactHistory, createAgentRuntime, createPackLoader, createSkillRegistry, defineTool, formatSkillAsPrompt, withImages, type AgentProvider as RuntimeProvider, type HistoryTurn, type ToolDefinition } from 'agent-runtime';
import type { AgentId, AgentInfo, Brief, CommandInfo, Limits } from 'contracts';
import { BUILTIN_HARNESS_PACKS } from 'harness-packs';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { z } from 'zod';
import type { BackendLaunch, BackendMeter, BackendReport } from '../../../../../platform/agentBackends/common/agentBackends';
import { costOf } from '../../../../../platform/agentBackends/common/usage';
import type { AgentProvider, AgentTask } from '../../../../../platform/agentHost/common/agentProvider';
import { MAIN_AGENT } from '../../../../../platform/agentHost/node/agentHost';
import type { InstructionPart } from '../../../../../platform/agentTrace/common/agentTrace';
import type { QuickAnswer } from '../../../../../platform/quickAsk/common/quickAsk';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { LimitGuard } from '../common/limitGuard';
import { ADAPTER_COMMANDS } from '../../../../services/tasks/common/tasks';
import { isAppTool } from '../common/appToolName';
import { hideSecret, toAppError } from '../common/runtimeErrors';
import { buildBriefPrompt, buildPrompt, describeAddition, describeInstruction, describeMarkAnswer, joinInstruction } from '../common/taskPrompt';

/** 앞 대화에 쓸 토큰. 넘으면 오래된 것부터 줄인다 */
const HISTORY_TOKENS = 40_000;
const KEEP_RECENT = 6;
const MAX_MODEL_CALLS = 200;
/** 사람이 답해야 끝나는 도구 */
const ASKS_HUMAN = new Set(['agent.askUser', 'web.handOver']);
/** 돌려준 그림을 모델이 눈으로 볼 도구 */
const SHOWS_IMAGES = new Set(['document.capture', 'source.capture', 'workspace.viewImage', 'web.openPage', 'web.capturePage', 'web.actOnPage', 'web.handOver']);
function imageIdsIn(output: unknown): string[] {
  if (typeof output !== 'object' || output === null) return [];
  return Object.entries(output).flatMap(([key, value]) => (key === 'imageId' && typeof value === 'string' ? [value] : imageIdsIn(value)));
}
const packs = createPackLoader(BUILTIN_HARNESS_PACKS);
const skillRegistry = createSkillRegistry();
const skillRefs = new Map<string, string>();
for (const pack of packs.packs()) {
  for (const rel of packs.manifest(pack).skills ?? []) {
    const ref = `${pack}:${rel}`;
    const skill = skillRegistry.registerMarkdown(ref, packs.text(ref));
    skillRefs.set(skill.id, ref);
  }
}

function resolveActiveSkills(commands: readonly CommandInfo[]): readonly { ref: string; text: string }[] {
  const available = new Set(commands.map(({ id }) => id));
  return skillRegistry
    .list()
    .filter((skill) => skill.recommendedTools && skill.recommendedTools.every((tool) => available.has(tool)))
    .map((skill) => ({ ref: skillRefs.get(skill.id) ?? skill.id, text: formatSkillAsPrompt(skill) }));
}

export interface OpenContext {
  readonly launch: BackendLaunch;
  /** 짧은 물음이면 null. 사람에게 허락을 물을 수 없다 */
  readonly task: AgentTask | null;
  /** 남은 양과 대화가 차지한 크기 */
  report(found: { meters?: readonly BackendMeter[]; context?: { used: number; size: number } }): void;
  /** 사람의 답을 기다리는 동안 */
  whileHuman<T>(work: () => Promise<T>): Promise<T>;
}

export interface RuntimeAgentProviderOptions {
  id: string;
  open(context: OpenContext): RuntimeProvider;
  inspect(launch: BackendLaunch, signal: AbortSignal): Promise<BackendReport>;
  signIn?(launch: BackendLaunch, methodId: string, signal: AbortSignal): Promise<BackendReport>;
  signOut?(launch: BackendLaunch, signal: AbortSignal): Promise<BackendReport>;
}

/** agent-runtime의 provider를 앱의 에이전트로 잇는다. 모델마다 다른 것은 `open`과 `inspect`뿐이다 */
export function createRuntimeAgentProvider({ id, open, inspect, signIn, signOut }: RuntimeAgentProviderOptions): AgentProvider {
  return {
    id,
    run: (task) => new RuntimeTask(task, open).run(),
    async answer(launch, { instruction, prompt }, signal) {
      const provider = open({ launch, task: null, report: () => undefined, whileHuman: (work) => work() });
      const run = createAgentRuntime({ providers: [provider], approve: async () => false }).run({ providerId: provider.id, sessionId: randomUUID(), prompt, history: [], instruction, tools: [], model: launch.model ?? undefined, maxModelCalls: 1 });
      const cancel = () => run.cancel();
      signal.addEventListener('abort', cancel, { once: true });
      if (signal.aborted) cancel();
      const startedAt = Date.now();
      const answer: Omit<QuickAnswer, 'durationMs'> = { text: '', tokens: null, cost: null };
      try {
        for await (const event of run.events) {
          if (event.type === 'text') answer.text += event.delta;
          else if (event.type === 'error') throw toAppError(event.code, event.message, launch.secret);
          else if (event.type === 'usage') {
            answer.tokens = { input: event.usage.input, output: event.usage.output, cached: event.usage.cached ?? 0, reasoning: event.usage.reasoning ?? 0 };
            answer.cost = event.cost ?? costOf(answer.tokens, launch.price);
          }
        }
        if (signal.aborted) throw new AppError('cancelled', '멈췄습니다');
        return { ...answer, durationMs: Date.now() - startedAt };
      } finally {
        signal.removeEventListener('abort', cancel);
      }
    },
    async inspect(launch, signal) {
      try {
        return await inspect(launch, signal);
      } catch (error) {
        const { code, message, hint } = AppError.from(error);
        throw new AppError(code, hideSecret(message, launch.secret), { hint });
      }
    },
    ...(signIn && {
      async signIn(launch, methodId, signal) {
        try {
          return await signIn(launch, methodId, signal);
        } catch (error) {
          const { code, message, hint } = AppError.from(error);
          throw new AppError(code, hideSecret(message, launch.secret), { hint });
        }
      },
    }),
    ...(signOut && {
      async signOut(launch, signal) {
        try {
          return await signOut(launch, signal);
        } catch (error) {
          const { code, message, hint } = AppError.from(error);
          throw new AppError(code, hideSecret(message, launch.secret), { hint });
        }
      },
    }),
  };
}

interface AgentTurn {
  agentId: AgentId | undefined;
  /** 규칙 팩에서 어느 차림을 썼는지 */
  recipe: 'main' | 'helper';
  parts: readonly InstructionPart[];
  prompt: string;
  history: readonly HistoryTurn[];
  tools: readonly ToolDefinition[];
  signal: AbortSignal;
}

class RuntimeTask {
  private readonly stop = new AbortController();
  private readonly guard: LimitGuard;
  private readonly runtime: ReturnType<typeof createAgentRuntime>;
  private readonly providerId: string;
  private sessions = 0;
  /** 에이전트마다 지금 도는 차례 */
  private readonly turns = new Map<AgentId, number>();
  /** 지금 도는 맨 위 에이전트에게 말을 더하는 길 */
  private steer: ((text: string) => void) | null = null;
  /** 끝나면 전할 말 */
  private readonly later: string[] = [];

  constructor(
    private readonly task: AgentTask,
    open: RuntimeAgentProviderOptions['open'],
  ) {
    this.guard = new LimitGuard(task.request.limits, (exceeded, limits) => this.askForMore(exceeded, limits), () => this.stop.abort());
    const provider = open({
      launch: task.backend,
      task,
      report: ({ meters, context }) => this.use({ meters: meters ? [...meters] : null, context: context ?? null }),
      whileHuman: (work) => this.guard.whileHuman(work),
    });
    this.providerId = provider.id;
    // 허락은 앱의 문(commandGate) 한 곳에서만 받는다. 여기서 또 묻지 않는다
    this.runtime = createAgentRuntime({ providers: [provider], approve: async () => true });
  }

  async run(): Promise<void> {
    const { task } = this;
    const signal = AbortSignal.any([task.signal, this.stop.signal]);
    if (task.request.limits.cost !== null && task.backend.price === null) task.say({ kind: 'thinking', text: '이 모델의 값을 몰라 비용 한도는 지킬 수 없습니다. 시간과 횟수만 지킵니다.\n' });
    this.guard.start();
    try {
      const commands = await task.commands();
      const parts = describeInstruction(packs.sections('main', 'desktop'), task.request, await this.readRules(commands), resolveActiveSkills(commands));
      const tools = this.bind(commands, undefined, signal);
      let prompt = buildPrompt(task.request, task.request.resume ? await this.readProgress() : null);
      let history = await this.recall();
      for (;;) {
        const text = await this.turn({ agentId: undefined, recipe: 'main', parts, prompt, history, tools, signal });
        this.collect();
        // 답을 마치는 사이에 더해진 말. 이어서 전한다
        const added = this.later.splice(0);
        if (added.length === 0) return;
        history = [...history, { id: `u${history.length}`, role: 'user', text: prompt }, { id: `a${history.length}`, role: 'assistant', text }];
        prompt = added.join('\n\n');
        task.say({ kind: 'text', text: '\n\n' });
      }
    } catch (error) {
      if (!this.guard.isStopped || task.signal.aborted) throw error;
      task.say({ kind: 'text', text: '\n\n정한 한도에서 멈췄습니다. 이어 하기를 누르면 남은 것부터 합니다.' });
      throw new AppError('cancelled', '정한 한도에서 멈췄습니다');
    } finally {
      this.guard.pause();
    }
  }

  /** 모델에게 한 번 맡겨 답을 받는다. 도구는 그 안에서 몇 번이든 부른다 */
  private async turn({ agentId, recipe, parts, prompt, history, tools, signal }: AgentTurn): Promise<string> {
    const { task } = this;
    const { backend: { model, effort, price, secret } } = task;
    const isMain = agentId === undefined;
    const place = { agentId: agentId ?? MAIN_AGENT, turn: ++this.sessions };
    this.turns.set(place.agentId, place.turn);
    const { trace } = task;
    trace?.({ kind: 'turn', ...place, recipe, parts: [...parts], history: history.map(({ role, text }) => ({ role, text })), prompt, tools: tools.map(({ name, description, effect }) => ({ name, description, effect: effect ?? 'write' })) });
    const run = this.runtime.run({
      providerId: this.providerId, sessionId: `${task.request.taskId}/${place.turn}`, prompt, history, instruction: joinInstruction(parts), tools, model: model ?? undefined, reasoningEffort: effort ?? undefined, maxModelCalls: MAX_MODEL_CALLS,
      ...(trace && { onExchange: (exchange) => trace({ kind: 'exchange', ...place, ...exchange }) }),
    });
    const cancel = () => run.cancel();
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) cancel();
    if (isMain) {
      this.steer = (text) => {
        trace?.({ kind: 'steer', ...place, text });
        run.steer(text, 'now');
      };
    }
    let failure: string | null = null;
    let text = '';
    const startedAt = Date.now();
    let calledAt = startedAt;
    let firstChunkMs: number | null = null;
    let turnFirstChunkMs: number | null = null;
    try {
      for await (const event of run.events) {
        if (event.type === 'text' || event.type === 'thought') {
          firstChunkMs ??= Date.now() - calledAt;
          turnFirstChunkMs ??= Date.now() - startedAt;
        }
        if (event.type === 'text') {
          text += event.delta;
          task.say({ kind: 'text', text: event.delta, agentId });
        } else if (event.type === 'thought') task.say({ kind: 'thinking', text: event.delta, agentId });
        // 앱을 거치지 않은 도구도 했다는 것은 보인다
        else if (event.type === 'tool_call' && !isAppTool(event.name, tools.map((tool) => tool.name), event.input)) task.say({ kind: 'thinking', text: `\n에이전트가 가진 도구를 씀: ${event.name}\n`, agentId });
        else if (event.type === 'usage') {
          const tokens = { input: event.usage.input, output: event.usage.output, cached: event.usage.cached ?? 0, reasoning: event.usage.reasoning ?? 0 };
          const cost = event.cost ?? costOf(tokens, price);
          this.guard.cost += cost ?? 0;
          const { wholeTurn = false } = event;
          // 합계를 마지막 단계의 시간과 짝지으면 속도가 틀린다
          this.use({ agentId, model: event.model ?? model, tokens, cost, wholeTurn, durationMs: Date.now() - (wholeTurn ? startedAt : calledAt), firstChunkMs: wholeTurn ? turnFirstChunkMs : firstChunkMs });
          calledAt = Date.now();
          firstChunkMs = null;
        } else if (event.type === 'tool_result') {
          calledAt = Date.now();
          firstChunkMs = null;
        } else if (event.type === 'error') {
          failure = `${event.code}: ${event.message}`;
          throw toAppError(event.code, event.message, secret);
        }
      }
      if (isMain) this.later.unshift(...run.pendingSteers().map((steer) => steer.text));
      return text;
    } finally {
      trace?.({ kind: 'turnEnd', ...place, error: failure });
      if (isMain) this.steer = null;
      signal.removeEventListener('abort', cancel);
    }
  }

  /** 앱의 command를 모델의 도구로. 줄을 그리고 허락을 받는 일은 앱이 한다 */
  private bind(commands: readonly CommandInfo[], agentId: AgentId | undefined, signal: AbortSignal): ToolDefinition[] {
    const isMain = agentId === undefined;
    const usable = commands.filter(({ id, access }) => !ADAPTER_COMMANDS.has(id) && (isMain || (access !== 'edit' && !id.startsWith('agent.'))));
    const tools = usable.map(({ id, description, inputSchema, access }) =>
      defineTool({
        name: id,
        description,
        input: z.looseObject({}),
        inputSchema: withoutDialect(inputSchema),
        effect: access === 'read' ? 'read' : 'write',
        run: async (input) => this.withSight(id, await this.call({ name: id, access, input, agentId, signal }, async () => {
          if (id === 'evaluation.save' && input['round']) {
            this.guard.rounds += 1;
            if (!(await this.guard.check())) throw new AppError('cancelled', '정한 한도에서 멈췄습니다');
          }
          const execute = () => this.task.execute(id, input, { agentId, signal });
          const output = await (ASKS_HUMAN.has(id) ? this.guard.whileHuman(execute) : execute());
          return id === 'agent.spawn' ? this.runHelper(output['agent'] as AgentInfo, input['brief'] as Brief, commands, signal) : output;
        })),
      }),
    );
    const wait = defineTool({
      name: 'agent.wait',
      description: '맡겨 둔 오래 걸리는 일(job)의 다음 소식을 기다린다. 끝났거나 정해 줄 것이 생기면 돌아온다. 맡겨 둔 일이 없으면 부르지 않는다',
      input: z.object({}),
      effect: 'read',
      run: (input) => this.call({ name: 'agent.wait', access: 'read', input, agentId, signal }, () => this.task.nextWake({ agentId, signal })),
    });
    return commands.some((command) => command.long) ? [...tools, wait] : tools;
  }

  /** 그림을 돌려주는 도구면 그림도 함께 보인다. 그림을 못 읽어도 글은 간다 */
  private async withSight(id: string, output: unknown): Promise<unknown> {
    if (!SHOWS_IMAGES.has(id)) return output;
    const images = await Promise.all(imageIdsIn(output).map((imageId) => this.task.image(imageId).catch(() => null)));
    return withImages(output, images.flatMap((data) => (data === null ? [] : [{ mimeType: 'image/png', data }])));
  }

  /** 도구 하나. 부르기 전에 한도를 보고, 마치면 그사이 사람이 더한 말을 전한다 */
  private async call({ signal, agentId = MAIN_AGENT, ...called }: { name: string; access: string; input: unknown; agentId: AgentId | undefined; signal: AbortSignal }, work: () => Promise<unknown>): Promise<unknown> {
    const { trace } = this.task;
    const turn = this.turns.get(agentId) ?? 0;
    const startedAt = performance.now();
    const record = (result: { output: unknown } | { error: string }) =>
      trace?.({ kind: 'tool', agentId, turn, ...called, ok: 'output' in result, output: 'output' in result ? result.output : null, error: 'error' in result ? result.error : null, durationMs: Math.round(performance.now() - startedAt) });
    try {
      if (!(await this.guard.check()) || signal.aborted) throw new AppError('cancelled', '멈췄습니다');
      const output = await work();
      record({ output });
      return output;
    } catch (error) {
      const { code, message, hint } = AppError.from(error);
      // 모델이 읽고 다르게 해 볼 수 있게 다음 방법까지 준다
      const said = `[${code}] ${message}${hint ? `. ${hint}` : ''}`;
      record({ error: said });
      throw new Error(said, { cause: error });
    } finally {
      this.collect();
    }
  }
  private collect(): void {
    for (const addition of this.task.takeAdditions()) {
      const text = describeAddition(addition);
      if (addition.when === 'now' && this.steer) this.steer(text);
      else this.later.push(text);
    }
    for (const answer of this.task.takeMarkAnswers()) (this.steer ?? ((text: string) => void this.later.push(text)))(describeMarkAnswer(answer));
  }

  /** 보조를 끝까지 돌리고 결론만 돌려준다. 보조가 실패해도 맡긴 쪽은 이어 간다 */
  private async runHelper(agent: AgentInfo, brief: Brief, commands: readonly CommandInfo[], signal: AbortSignal): Promise<unknown> {
    const { agentId } = agent;
    const own = this.task.signalOf(agentId);
    let deadline = new AbortController().signal;
    const finish = async (status: 'done' | 'stopped' | 'failed', result: string) => {
      await this.task.execute('agent.finish', { agentId, status, summary: result.slice(0, 200) });
      return { agent: { ...agent, status }, result };
    };
    try {
      // 차례를 기다린 시간은 한도에 넣지 않는다
      await this.guard.whileHuman(() => this.task.beginHelper(agentId));
      deadline = AbortSignal.timeout(Math.min(2 ** 31 - 1, Math.max(1, Math.round(brief.limits.minutes * 60_000))));
      const stop = AbortSignal.any([signal, deadline, own]);
      const parts = describeInstruction(packs.sections('helper', 'desktop'), { ...this.task.request, permission: 'read_only' }, null);
      return await finish('done', await this.turn({ agentId, recipe: 'helper', parts, prompt: buildBriefPrompt(brief), history: [], tools: this.bind(commands, agentId, stop), signal: stop }));
    } catch (error) {
      if (signal.aborted) throw error;
      if (own.aborted) return finish('stopped', '사람이 이 보조를 멈췄습니다. 같은 일을 다시 맡기지 마세요');
      return finish(deadline.aborted ? 'stopped' : 'failed', deadline.aborted ? '맡긴 시간 안에 끝내지 못했습니다' : AppError.from(error).message);
    }
  }

  private async askForMore(exceeded: 'minutes' | 'rounds' | 'cost', limits: Limits): Promise<boolean> {
    const what = { minutes: `${limits.minutes}분`, rounds: `평가 ${limits.rounds}번`, cost: `$${limits.cost ?? 0}` }[exceeded];
    try {
      const { choiceIds, skipped } = await this.task.requestApproval({
        kind: 'limit', text: '더 할까요?', why: `정한 한도(${what})에 이르렀습니다`, allowText: false,
        choices: [{ id: 'more', label: '더 하기', detail: '처음 정한 만큼 더 합니다', recommended: true }, { id: 'stop', label: '여기까지', detail: '한 것은 남고, 나중에 이어 할 수 있습니다', recommended: false }],
      });
      return !skipped && choiceIds.includes('more');
    } catch {
      // 물을 수 없으면 더 쓰지 않는다
      return false;
    }
  }

  private async readRules(commands: readonly CommandInfo[]): Promise<string | null> {
    if (!commands.some(({ id }) => id === 'workspace.readRules')) return null;
    // 약속을 읽지 못해도 일은 한다. 실패한 줄은 화면에 남는다
    const { rules } = (await this.task.execute('workspace.readRules', {}).catch(() => ({ rules: null }))) as { rules: { blocks: { text: string }[] } | null };
    return rules ? rules.blocks.map((block) => block.text).join('\n\n') : null;
  }
  private async readProgress(): Promise<string> {
    const { run, changed } = (await this.task.execute('task.read', { taskId: this.task.request.taskId })) as { run: { todos: unknown; decisions: unknown; jobIds: unknown }; changed: unknown };
    return JSON.stringify({ todos: run.todos, decisions: run.decisions, jobIds: run.jobIds, 그사이바뀐문서: changed });
  }
  private async recall(): Promise<HistoryTurn[]> {
    const turns = this.task.history.filter(({ text }) => text.trim() !== '').map(({ role, text }, index): HistoryTurn => ({ id: `h${index}`, role, text }));
    return (await compactHistory(turns, { maxHistoryTokens: HISTORY_TOKENS, keepRecentTurns: KEEP_RECENT })).turns;
  }
  private use(use: Partial<Parameters<AgentTask['use']>[0]>): void {
    this.task.use({ model: this.task.backend.model, tokens: null, cost: null, durationMs: null, firstChunkMs: null, wholeTurn: false, meters: null, context: null, ...use, minutes: this.guard.minutes, rounds: this.guard.rounds });
  }
}

/** 모델 서버들은 이 칸을 모르거나 싫어한다 */
function withoutDialect({ $schema: _, ...schema }: Record<string, unknown>): Record<string, unknown> {
  return schema;
}
