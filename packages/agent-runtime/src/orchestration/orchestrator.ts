import type { ContextBudget, ContextItem, ContextPack, HistoryTurn } from '../contract/context';
import type { TaskLifecycleState, TaskLimits } from '../contract/task';
import type { AgentEvent, ToolDefinition } from '../contract/types';
import type { ContextManager } from '../context/contextAssembler';
import type { ModelRouter } from '../core/modelRouter';
import type { QuotaTracker } from '../core/quotaTracker';
import type { AgentRun, AgentRuntime } from '../core/runtime';
import type { InteractionBridge } from '../interactions/bridge';
import type { ProfileRegistry } from '../profiles/profileRegistry';
import { createCancellationTree } from './cancellationTree';
import { runOrchestrationGraph, type GraphNodeStatus } from './graphRunner';
import { createSubagentScheduler, type ScheduledTaskSnapshot } from './scheduler';
import { createInProcessWorkerExecutor, type WorkerExecutor } from './workerPort';

export interface SubagentMissionTask {
  id: string;
  name: string;
  profileId: string;
  prompt: string;
  dependsOn?: readonly string[];
  contextItems?: readonly ContextItem[];
  limits?: TaskLimits;
}

export interface MissionRequest {
  missionId: string;
  mode: 'parallel' | 'sequential' | 'dag';
  orchestratorProfileId: string;
  goal: string;
  subtasks: readonly SubagentMissionTask[];
  /** 최종 종합(Fan-in) 에이전트 실행 여부 (기본 true) */
  synthesize?: boolean;
  sharedContext?: readonly ContextItem[];
  history?: readonly HistoryTurn[];
  budget?: ContextBudget;
  limits?: TaskLimits;
  maxConcurrency?: number;
}

export interface MissionSubagentResult {
  id: string;
  name: string;
  profileId: string;
  modelId: string;
  providerId: string;
  workerId: string;
  state: TaskLifecycleState;
  output: string;
  thoughts: string;
  events: AgentEvent[];
  contextPack?: ContextPack;
  durationMs: number;
  error?: string;
}

export interface MissionProgress {
  missionId: string;
  state: TaskLifecycleState;
  scheduled: readonly ScheduledTaskSnapshot[];
  graph: readonly GraphNodeStatus[];
  results: readonly MissionSubagentResult[];
  synthesis?: MissionSubagentResult;
  events: readonly { at: number; agentId: string; event: AgentEvent }[];
}

export interface MissionHandle {
  readonly missionId: string;
  readonly done: Promise<MissionProgress>;
  cancel(): void;
  stop(): void;
  cancelSubagent(subtaskId: string): void;
  steer(text: string, when?: 'now' | 'after'): void;
  snapshot(): MissionProgress;
}

export interface OrchestratorOptions {
  runtime: AgentRuntime;
  profiles: ProfileRegistry;
  contextManager: ContextManager;
  router: ModelRouter;
  quota?: QuotaTracker;
  interactions?: InteractionBridge;
  allTools?: readonly ToolDefinition[];
  executor?: WorkerExecutor;
}

/** 메인 오케스트레이터: 프로파일 · 컨텍스트 · 백엔드 라우팅 · 병렬 스케줄러 · 취소 트리를 통합 조율한다 */
export function createOrchestrator(options: OrchestratorOptions) {
  const { runtime, profiles, contextManager, router, quota, interactions, allTools = [], executor = createInProcessWorkerExecutor() } = options;

  return {
    executor,
    runMission(request: MissionRequest, onProgress?: (progress: MissionProgress) => void): MissionHandle {
      const tree = createCancellationTree();
      const rootSignal = tree.register('__mission__');
      const activeRuns = new Map<string, AgentRun>();
      const results = new Map<string, MissionSubagentResult>();
      const timeline: { at: number; agentId: string; event: AgentEvent }[] = [];
      let synthesis: MissionSubagentResult | undefined;
      let missionState: TaskLifecycleState = 'running';
      let scheduledSnapshots: readonly ScheduledTaskSnapshot[] = [];
      let graphStatuses: readonly GraphNodeStatus[] = [];

      const budget: ContextBudget = request.budget ?? { maxTokens: 8_000, reserveOutputTokens: 1_500 };

      const snapshot = (): MissionProgress => ({
        missionId: request.missionId,
        state: missionState,
        scheduled: scheduledSnapshots,
        graph: graphStatuses,
        results: [...results.values()],
        synthesis,
        events: [...timeline],
      });
      const emit = () => onProgress?.(snapshot());

      const scheduler = createSubagentScheduler({
        maxConcurrency: request.maxConcurrency ?? 5,
        parentLimits: request.limits,
        executor,
        onUpdate: (snaps) => {
          scheduledSnapshots = snaps;
          emit();
        },
      });

      const executeSingle = async (
        id: string,
        name: string,
        profileId: string,
        prompt: string,
        extraContext: readonly ContextItem[],
        parentId: string | null,
        limits?: TaskLimits,
      ): Promise<MissionSubagentResult> => {
        const subSignal = tree.register(id, '__mission__');
        const startedAt = Date.now();
        const resolvedProfile = profiles.resolve(profileId, allTools, prompt);
        const route = router.resolve({ role: resolvedProfile.profile.role, preferredModel: resolvedProfile.profile.preferredModel });

        const contextPack = await contextManager.assemble({
          systemPrompt: resolvedProfile.compiledInstruction,
          items: [...(request.sharedContext ?? []), ...extraContext],
          history: request.history,
          budget,
          signal: subSignal,
        });

        let output = '';
        let thoughts = '';
        const events: AgentEvent[] = [];
        let workerUsed = 'main';

        try {
          await scheduler.schedule(
            { id, name, profileId, parentId, limits },
            async ({ workerId }) => {
              workerUsed = workerId;
              const sessionId = `${request.missionId}:${id}`;
              const run = runtime.run({
                providerId: route.providerId,
                sessionId,
                prompt,
                model: route.modelId,
                instruction: contextPack.renderedSystem,
                tools: resolvedProfile.tools.allowed,
                contextPack,
                profileId,
                requestInteraction: interactions
                  ? (kind, payload) => interactions.emit(sessionId, kind, payload, subSignal)
                  : undefined,
              });
              activeRuns.set(id, run);
              const onAbort = () => run.cancel();
              subSignal.addEventListener('abort', onAbort, { once: true });

              try {
                for await (const event of run.events) {
                  events.push(event);
                  timeline.push({ at: Date.now(), agentId: id, event });
                  if (event.type === 'text') output += event.delta;
                  if (event.type === 'thought') thoughts += event.delta;
                  emit();
                }
              } finally {
                subSignal.removeEventListener('abort', onAbort);
                activeRuns.delete(id);
              }
            },
            subSignal,
          );

          const last = events.at(-1);
          const state: TaskLifecycleState =
            last?.type === 'error' ? (last.code === 'cancelled' ? 'cancelled' : 'failed') : subSignal.aborted ? 'cancelled' : 'done';
          const result: MissionSubagentResult = {
            id,
            name,
            profileId,
            modelId: route.modelId,
            providerId: route.providerId,
            workerId: workerUsed,
            state,
            output,
            thoughts,
            events,
            contextPack,
            durationMs: Date.now() - startedAt,
            error: last?.type === 'error' ? last.message : undefined,
          };
          if (id === '__synthesis__') synthesis = result;
          else results.set(id, result);
          emit();
          return result;
        } catch (error) {
          const result: MissionSubagentResult = {
            id,
            name,
            profileId,
            modelId: route.modelId,
            providerId: route.providerId,
            workerId: workerUsed,
            state: subSignal.aborted ? 'cancelled' : 'failed',
            output,
            thoughts,
            events,
            contextPack,
            durationMs: Date.now() - startedAt,
            error: error instanceof Error ? error.message : String(error),
          };
          if (id === '__synthesis__') synthesis = result;
          else results.set(id, result);
          emit();
          throw error;
        }
      };

      const done = (async (): Promise<MissionProgress> => {
        try {
          const graphNodes = request.subtasks.map((task, idx) => {
            const deps =
              request.mode === 'sequential'
                ? idx > 0
                  ? [request.subtasks[idx - 1]!.id]
                  : []
                : request.mode === 'parallel'
                  ? []
                  : [...(task.dependsOn ?? [])];
            return {
              id: task.id,
              label: task.name,
              dependsOn: deps,
              run: async ({ results: prior }: { results: ReadonlyMap<string, unknown> }) => {
                const priorSummary =
                  deps.length > 0
                    ? `\n\n[선행 서브에이전트 결과]\n${deps
                        .map((depId) => {
                          const prev = prior.get(depId) as MissionSubagentResult | undefined;
                          return prev ? `- ${prev.name}: ${prev.output}` : '';
                        })
                        .filter(Boolean)
                        .join('\n')}`
                    : '';
                return executeSingle(
                  task.id,
                  task.name,
                  task.profileId,
                  `${task.prompt}${priorSummary}`,
                  task.contextItems ?? [],
                  '__orchestrator__',
                  task.limits,
                );
              },
            };
          });

          const graphOutcome = await runOrchestrationGraph(graphNodes, {
            signal: rootSignal,
            onStatus: (nodes) => {
              graphStatuses = nodes;
              emit();
            },
          });

          if (graphOutcome.status === 'done' && request.synthesize !== false && !rootSignal.aborted) {
            const summaryPrompt = `목표: ${request.goal}\n\n서브에이전트 결과 종합:\n${[...results.values()]
              .map((r) => `## ${r.name} (${r.profileId}, ${r.modelId})\n${r.output}`)
              .join('\n\n')}`;
            synthesis = await executeSingle(
              '__synthesis__',
              '오케스트레이터 종합',
              request.orchestratorProfileId,
              summaryPrompt,
              [],
              null,
              request.limits,
            );
          }

          missionState = rootSignal.aborted
            ? 'cancelled'
            : graphOutcome.status === 'failed'
              ? 'failed'
              : quota?.snapshot().status === 'exceeded'
                ? 'stopped'
                : 'done';
        } catch {
          missionState = rootSignal.aborted ? 'cancelled' : 'failed';
        }
        emit();
        return snapshot();
      })();

      return {
        missionId: request.missionId,
        done,
        cancel: () => {
          missionState = 'cancelled';
          tree.cancelAll();
          for (const run of activeRuns.values()) run.cancel();
          emit();
        },
        stop: () => {
          for (const run of activeRuns.values()) run.stop();
        },
        cancelSubagent: (subtaskId: string) => {
          tree.cancelNode(subtaskId);
          activeRuns.get(subtaskId)?.cancel();
          emit();
        },
        steer: (text: string, when: 'now' | 'after' = 'after') => {
          for (const run of activeRuns.values()) run.steer(text, when);
        },
        snapshot,
      };
    },
  };
}
export type Orchestrator = ReturnType<typeof createOrchestrator>;
