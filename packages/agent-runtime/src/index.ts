// Contract types
export type * from './contract/types';
export { BackendModeSchema, type BackendMode, type BackendSelection, type CredentialResolver, type ModelRole, type ModelSpec, type QuotaSnapshot } from './contract/backend';
export type * from './contract/task';
export type * from './contract/profile';
export type * from './contract/context';
export type * from './contract/interaction';
export type * from './contract/telemetry';
export type * from './contract/trace';
export type * from './contract/harness';
export type * from './contract/run';
export type * from './contract/session';

// Harness pack loader & proposal gates (Markdown · Outline · Resource)
export { createPackLoader, type PackLoader } from './harness/packLoader';
export { runProposalGates, trigramJaccard } from './harness/gates';

// Core runtime, tools, hooks, model router, quota tracker, lifecycle, fallback, sessions
export { createAgentRuntime, type AgentRun, type AgentRuntime, type AgentRuntimeOptions, type RunRequest } from './core/runtime';
export { defineTool, bindTools, type BindToolsOptions } from './core/tools';
export { createHookRunner, type HookRunner, type RunHookContext, type RuntimeHook } from './core/hooks';
export { createModelRouter, DEFAULT_MODEL_CATALOG, type ModelRouter, type ModelRouterOptions, type RouteResult } from './core/modelRouter';
export { createQuotaTracker, parseRateLimitHeaders, type QuotaTracker, type QuotaTrackerOptions, type RateLimitHeaders } from './core/quotaTracker';
export { createRetryPolicy, DEFAULT_RETRY_POLICY, type RetryPolicy } from './core/retryPolicy';
export { createApprovalService, createMemoryAgreementRepository, type AgreementRepository, type ApprovalService } from './core/approvalService';
export {
  createProviderStateStore,
  formatRemainingTime,
  parseResetAfterMs,
  type ProviderStatePersistence,
  type ProviderStateStore,
} from './core/providerState';
export {
  classifyFailureCode,
  createFallbackRouter,
  createPolicyHarness,
  type FallbackRouterOptions,
  type StructuredLlmCall,
  type StructuredLlmHarness,
  type StructuredLlmResult,
} from './core/fallbackRouter';
export {
  createMemoryRunRepository,
  createRunLifecycleManager,
  INTERRUPTED_CODE,
  isRunTerminal,
  isRunWaiting,
  UNRECORDABLE_RESULT_CODE,
  type ManagedRunRepository,
  type ResumeHandler,
  type RunLedgerPort,
  type RunLifecycleManager,
  type RunLifecycleManagerOptions,
} from './core/runLifecycle';
export {
  createSessionRegistry,
  formatAnchorLabel,
  type SessionRegistry,
  type SessionRegistryOptions,
} from './core/sessionRegistry';

// Profiles, rules, skills, tool scoping, skill-up
export { createRuleRegistry, type RuleRegistry } from './profiles/ruleRegistry';
export { createSkillRegistry, formatSkillAsPrompt, parseSkillMarkdown, type SkillRegistry } from './profiles/skillRegistry';
export { scopeToolsForProfile, type ScopedToolsResult } from './profiles/toolScoping';
export { createProfileRegistry, type ProfileRegistry, type ProfileRegistryOptions, type ResolvedProfile } from './profiles/profileRegistry';
export { createSkillUpManager, type ProfilePerformanceSummary, type SkillUpAdvice, type SkillUpManager, type SkillUpOptions } from './profiles/skillUp';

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

// Multi-agent orchestration, parallel scheduling & ReAct loop
export { createCancellationTree, type CancellationTree } from './orchestration/cancellationTree';
export { createInProcessWorkerExecutor, createWorkerPoolExecutor, validateSubagentLimits, type WorkerExecutor, type WorkerSlotInfo } from './orchestration/workerPort';
export { createSubagentScheduler, type ScheduledTaskSnapshot, type SubagentScheduler, type SubagentSchedulerOptions } from './orchestration/scheduler';
export { runOrchestrationGraph, type GraphNodeSpec, type GraphNodeStatus, type GraphRunResult } from './orchestration/graphRunner';
export { compactJson, runReActLoop, type ReActToolOutcome, type ReActToolSpec, type ReActTraceWriter, type ReActTurn, type RunReActLoopInput } from './orchestration/reactLoop';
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
