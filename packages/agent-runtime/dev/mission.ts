import { createOrchestration, StepError, type RunState, type StepOrder, type StepSpec } from 'orchestration';
import type {
  AgentEvent,
  AgentRun,
  AgentRuntime,
  ContextBudget,
  ContextItem,
  ContextManager,
  ContextPack,
  HistoryTurn,
  InteractionBridge,
  ModelRouter,
  ProfileRegistry,
  TaskLimits,
  ToolDefinition,
} from '../src/index';

/**
 * orchestration과 agent-runtime을 잇는 본보기. 앱도 이렇게 잇는다.
 * 차례, 한도, 그만두기는 orchestration이 맡고, 여기서는 일 하나를 에이전트에게 맡기는 법만 정한다
 */
export interface MissionTask {
  id: string;
  name: string;
  profileId: string;
  prompt: string;
  dependsOn?: readonly string[];
  limits?: TaskLimits;
}

export interface MissionRequest {
  missionId: string;
  mode: 'parallel' | 'sequential' | 'dag';
  orchestratorProfileId: string;
  goal: string;
  subtasks: readonly MissionTask[];
  sharedContext?: readonly ContextItem[];
  history?: readonly HistoryTurn[];
  budget?: ContextBudget;
  limits?: TaskLimits;
  maxConcurrency?: number;
}

export interface MissionResult {
  modelId: string;
  output: string;
  contextPack: ContextPack;
  durationMs: number;
}

export interface MissionProgress {
  state: RunState;
  tasks: { id: string; name: string; profileId: string; status: RunState['steps'][number]['status']; error: string | null; result?: MissionResult }[];
  events: readonly { agentId: string; event: AgentEvent }[];
}

export interface MissionOptions {
  runtime: AgentRuntime;
  profiles: ProfileRegistry;
  contextManager: ContextManager;
  router: ModelRouter;
  interactions?: InteractionBridge;
  allTools?: readonly ToolDefinition[];
}

export const SYNTHESIS = '__synthesis__';

const limitsOf = (limits: TaskLimits | undefined) => {
  if (!limits) return undefined;
  const { minutes, rounds, costUsd, maxTokens } = limits;
  const spend = Object.entries({ rounds, costUsd, tokens: maxTokens }).filter((entry): entry is [string, number] => entry[1] != null);
  return { ...(minutes === undefined ? {} : { timeMs: minutes * 60_000 }), spend: Object.fromEntries(spend) };
};

function stepsOf({ mode, subtasks, orchestratorProfileId, goal }: MissionRequest): StepSpec[] {
  const steps = subtasks.map((task, i): StepSpec => {
    const after = mode === 'sequential' ? subtasks.slice(Math.max(0, i - 1), i).map(({ id }) => id) : mode === 'dag' ? [...(task.dependsOn ?? [])] : [];
    return { id: task.id, title: task.name, kind: 'agent', input: { profileId: task.profileId, prompt: task.prompt }, after, limits: limitsOf(task.limits) };
  });
  return [...steps, { id: SYNTHESIS, title: '종합', kind: 'agent', input: { profileId: orchestratorProfileId, prompt: `목표: ${goal}` }, after: subtasks.map(({ id }) => id) }];
}

export function runMission(options: MissionOptions, request: MissionRequest, onProgress?: (progress: MissionProgress) => void) {
  const { runtime, profiles, contextManager, router, interactions, allTools = [] } = options;
  const runs = new Map<string, AgentRun>();
  const events: { agentId: string; event: AgentEvent }[] = [];

  const orchestration = createOrchestration({
    onEvent: () => onProgress?.(snapshot()),
    async run({ stepId, input, before }: StepOrder, { signal, spend }): Promise<MissionResult> {
      const startedAt = Date.now();
      const { profileId, prompt } = input as { profileId: string; prompt: string };
      const resolved = profiles.resolve(profileId, allTools, prompt);
      const route = router.resolve({ role: resolved.profile.role, preferredModel: resolved.profile.preferredModel });
      const contextPack = await contextManager.assemble({
        systemPrompt: resolved.compiledInstruction,
        items: [...(request.sharedContext ?? [])],
        history: request.history,
        budget: request.budget ?? { maxTokens: 8_000, reserveOutputTokens: 1_500 },
        signal,
      });
      const found = before.map(({ title, result }) => `## ${title}\n${(result as MissionResult).output}`).join('\n\n');
      const sessionId = `${request.missionId}:${stepId}`;
      const run = runtime.run({
        providerId: route.providerId,
        sessionId,
        prompt: found ? `${prompt}\n\n${found}` : prompt,
        model: route.modelId,
        instruction: contextPack.renderedSystem,
        tools: resolved.tools.allowed,
        contextPack,
        profileId,
        requestInteraction: interactions ? (kind, payload) => interactions.emit(sessionId, kind, payload, signal) : undefined,
      });
      runs.set(stepId, run);
      signal.addEventListener('abort', run.cancel, { once: true });
      if (signal.aborted) run.cancel();
      let output = '';
      let cost = 0;
      try {
        for await (const event of run.events) {
          events.push({ agentId: stepId, event });
          if (event.type === 'text') output += event.delta;
          if (event.type === 'usage') {
            const { costUsd } = run.usage();
            spend({ rounds: 1, tokens: event.usage.input + event.usage.output, costUsd: Math.max(0, costUsd - cost) });
            cost = costUsd;
          }
          // 모델이 실패하면 일도 실패다
          if (event.type === 'error') throw new StepError(event.code, event.message);
          onProgress?.(snapshot());
        }
      } finally {
        signal.removeEventListener('abort', run.cancel);
        runs.delete(stepId);
      }
      // 화면에 보일 것만 담는다. undefined가 든 칸은 저장할 때 사라진다
      return { modelId: route.modelId, output, contextPack, durationMs: Date.now() - startedAt };
    },
  });
  const handle = orchestration.start({ steps: stepsOf(request), maxRunning: request.maxConcurrency, limits: limitsOf(request.limits) }, { id: request.missionId });

  function snapshot(): MissionProgress {
    const state = handle.state();
    const specs = new Map(state.plan.steps.map((spec) => [spec.id, spec]));
    return {
      state,
      tasks: state.steps.map(({ id, status, failure, result }) => {
        const { title = id, input } = specs.get(id)!;
        return { id, name: title, profileId: (input as { profileId: string }).profileId, status, error: failure?.message ?? null, ...(result ? { result: result as MissionResult } : {}) };
      }),
      events: [...events],
    };
  }

  return {
    done: handle.done.then(snapshot),
    snapshot,
    cancel: handle.cancel,
    cancelTask: handle.cancelStep,
    /** 도는 에이전트 모두에게 한 마디 한다 */
    steer(text: string, when?: 'now' | 'after') {
      for (const run of runs.values()) run.steer(text, when);
    },
    /** 새로 시작하지 않고, 하던 것은 지금 걸음까지만 한다 */
    stop() {
      handle.stop();
      for (const run of runs.values()) run.stop();
    },
  };
}
export type Mission = ReturnType<typeof runMission>;
