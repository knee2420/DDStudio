// Contract types
export type * from './contract/types';
export { BackendModeSchema, type BackendMode, type BackendSelection, type CredentialResolver, type ModelRole, type ModelSpec, type QuotaSnapshot } from './contract/backend';
export type * from './contract/task';
export type * from './contract/profile';
export type * from './contract/context';
export type * from './contract/interaction';
export type * from './contract/telemetry';

// Core runtime, tools, hooks, model router, quota tracker
export { createAgentRuntime, type AgentRun, type AgentRuntime, type AgentRuntimeOptions, type RunRequest } from './core/runtime';
export { defineTool, bindTools, type BindToolsOptions } from './core/tools';
export { createHookRunner, type HookRunner, type RunHookContext, type RuntimeHook } from './core/hooks';
export { createModelRouter, DEFAULT_MODEL_CATALOG, type ModelRouter, type ModelRouterOptions, type RouteResult } from './core/modelRouter';
export { createQuotaTracker, parseRateLimitHeaders, type QuotaTracker, type QuotaTrackerOptions, type RateLimitHeaders } from './core/quotaTracker';

// Profiles, rules, skills, tool scoping, skill-up
export { createRuleRegistry, type RuleRegistry } from './profiles/ruleRegistry';
export { createSkillRegistry, parseSkillMarkdown, type SkillRegistry } from './profiles/skillRegistry';
export { scopeToolsForProfile, type ScopedToolsResult } from './profiles/toolScoping';
export { createProfileRegistry, type ProfileRegistry, type ProfileRegistryOptions, type ResolvedProfile } from './profiles/profileRegistry';
export { createSkillUpManager, type ProfilePerformanceSummary, type SkillUpManager } from './profiles/skillUp';

// Extensible context manager
export { createContextRegistry, type ContextRegistry } from './context/contextRegistry';
export { allocateContextBudget, estimateTokens, truncateToTokenBudget, type BudgetCandidate } from './context/budgetManager';
export { compactHistory, type CompactionOptions, type CompactionResult } from './context/compaction';
export { planPromptCache } from './context/cachePlanner';
export { createContextManager, type AssembleContextInput, type ContextManager } from './context/contextAssembler';

// Extensible interactions
export { createInteractionRegistry, defineInteraction, type InteractionRegistry } from './interactions/interactionRegistry';
export { createInteractionBridge, type InteractionBridge, type InteractionHistoryEntry } from './interactions/bridge';
export { ApprovalInteraction, AskInteraction, BUILTIN_INTERACTIONS, EvidenceInteraction, MarkInteraction } from './interactions/builtin';

// Multi-agent orchestration & parallel scheduling
export { createCancellationTree, type CancellationTree } from './orchestration/cancellationTree';
export { createInProcessWorkerExecutor, createWorkerPoolExecutor, validateSubagentLimits, type WorkerExecutor, type WorkerSlotInfo } from './orchestration/workerPort';
export { createSubagentScheduler, type ScheduledTaskSnapshot, type SubagentScheduler, type SubagentSchedulerOptions } from './orchestration/scheduler';
export { runOrchestrationGraph, type GraphNodeSpec, type GraphNodeStatus, type GraphRunResult } from './orchestration/graphRunner';
export {
  createOrchestrator,
  type MissionHandle,
  type MissionProgress,
  type MissionRequest,
  type MissionSubagentResult,
  type Orchestrator,
  type OrchestratorOptions,
  type SubagentMissionTask,
} from './orchestration/orchestrator';
