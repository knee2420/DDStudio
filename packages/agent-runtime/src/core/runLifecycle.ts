import type {
  ManagedRun,
  ManagedRunCost,
  ManagedRunEvent,
  ManagedRunInput,
  ManagedRunStatus,
  RunLedgerEntry,
} from '../contract/run';
import type { ApprovalService } from './approvalService';
import { DEFAULT_RETRY_POLICY, type RetryPolicy } from './retryPolicy';

/**
 * 에이전트 실행 생애주기 · 입력 스냅샷 재개 · 부팅 시 고아 실행 정리 · 원장 단일 기록 (`agent-core/runtime/runtime.py` 대응).
 */

export const INTERRUPTED_CODE = 'AGENT_RUN_INTERRUPTED';
export const UNRECORDABLE_RESULT_CODE = 'AGENT_RESULT_UNRECORDABLE';

export interface RunLedgerPort {
  record(entry: RunLedgerEntry): unknown;
}

export interface ManagedRunRepository {
  append(runId: string, event: ManagedRunEvent): ManagedRun;
  get(runId: string): ManagedRun | null;
  saveInput(runId: string, input: ManagedRunInput): void;
  getInput(runId: string): ManagedRunInput | null;
  listAll(): readonly ManagedRun[];
  listUnfinished(): readonly ManagedRun[];
}

const TERMINAL_STATUSES = new Set<ManagedRunStatus>(['succeeded', 'failed']);
const WAITING_STATUSES = new Set<ManagedRunStatus>(['waiting_for_configuration', 'waiting_for_approval']);

export function isRunTerminal(run: ManagedRun): boolean {
  return TERMINAL_STATUSES.has(run.status);
}

export function isRunWaiting(run: ManagedRun): boolean {
  return WAITING_STATUSES.has(run.status);
}

export function createMemoryRunRepository(): ManagedRunRepository {
  const runs = new Map<string, ManagedRun>();
  const inputs = new Map<string, ManagedRunInput>();

  return {
    append(runId, event) {
      const prev = runs.get(runId);
      const now = event.timestamp;
      let status: ManagedRunStatus = prev?.status ?? 'queued';
      if (event.type === 'queued') status = 'queued';
      else if (event.type === 'started' || event.type === 'resumed') status = 'running';
      else if (event.type === 'waiting') status = event.status ?? 'waiting_for_approval';
      else if (event.type === 'succeeded') status = 'succeeded';
      else if (event.type === 'failed') status = 'failed';

      const prevCost = prev?.totalCost ?? { inputTokens: 0, outputTokens: 0, cachedTokens: 0, costUsd: 0 };
      const totalCost: ManagedRunCost = event.cost
        ? {
            inputTokens: prevCost.inputTokens + event.cost.inputTokens,
            outputTokens: prevCost.outputTokens + event.cost.outputTokens,
            cachedTokens: (prevCost.cachedTokens ?? 0) + (event.cost.cachedTokens ?? 0),
            costUsd: Math.round((prevCost.costUsd + event.cost.costUsd) * 100_000) / 100_000,
          }
        : prevCost;

      const next: ManagedRun = {
        runId,
        agentName: event.agentName ?? prev?.agentName ?? 'agent',
        status,
        traceId: event.traceId ?? prev?.traceId ?? null,
        docId: event.docId ?? prev?.docId ?? null,
        agreementId: event.agreementId !== undefined ? event.agreementId : prev?.agreementId ?? null,
        errorCode: event.errorCode !== undefined ? event.errorCode : event.type === 'resumed' ? null : prev?.errorCode ?? null,
        createdAt: prev?.createdAt ?? now,
        updatedAt: now,
        totalCost,
        result: event.result ?? prev?.result,
        events: [...(prev?.events ?? []), event],
      };
      runs.set(runId, next);
      return next;
    },

    get: (runId) => runs.get(runId) ?? null,
    saveInput: (runId, input) => {
      inputs.set(runId, input);
    },
    getInput: (runId) => inputs.get(runId) ?? null,
    listAll: () => [...runs.values()],
    listUnfinished: () => [...runs.values()].filter((r) => !isRunTerminal(r)),
  };
}

export type ResumeHandler = (payload: Readonly<Record<string, unknown>>, reportProgress: (detail: Record<string, unknown>) => void) => Promise<Record<string, unknown>>;

export interface RunLifecycleManagerOptions {
  readonly repository?: ManagedRunRepository;
  readonly approvals?: ApprovalService;
  readonly ledger?: RunLedgerPort;
  readonly policy?: RetryPolicy;
}

export interface RunLifecycleManager {
  registerUseCase(name: string, handler: ResumeHandler): void;
  execute<T>(
    agentName: string,
    operation: (reportProgress: (detail: Record<string, unknown>) => void, runId: string) => Promise<T>,
    opts?: { readonly traceId?: string; readonly docId?: string; readonly runInput?: ManagedRunInput },
  ): Promise<{ readonly run: ManagedRun; readonly result: T }>;
  submit(
    agentName: string,
    operation: (reportProgress: (detail: Record<string, unknown>) => void, runId: string) => Promise<Record<string, unknown>>,
    opts?: { readonly docId?: string; readonly runInput?: ManagedRunInput },
  ): ManagedRun;
  resume(runId: string): Promise<ManagedRun | null>;
  markWaiting(runId: string, opts: { readonly failureCode?: string | null; readonly docId?: string | null; readonly reason?: string }): ManagedRun | null;
  markFailed(runId: string, opts: { readonly errorCode: string; readonly detail?: string }): ManagedRun | null;
  settleFailure(
    runId: string,
    opts: { readonly errorCode: string; readonly docId?: string | null; readonly detail?: string; readonly reason?: string; readonly attempt?: number },
  ): ManagedRun | null;
  recordCost(
    runId: string,
    cost: ManagedRunCost,
    meta: { readonly provider: string; readonly model: string; readonly status?: RunLedgerEntry['status']; readonly failureCode?: string | null; readonly durationSeconds?: number },
  ): void;
  sweepOrphans(): readonly ManagedRun[];
  get(runId: string): ManagedRun | null;
  listAll(): readonly ManagedRun[];
  subscribe(listener: () => void): () => void;
}

export function createRunLifecycleManager(options: RunLifecycleManagerOptions = {}): RunLifecycleManager {
  const repo = options.repository ?? createMemoryRunRepository();
  const approvals = options.approvals;
  const ledger = options.ledger;
  const policy = options.policy ?? DEFAULT_RETRY_POLICY;
  const handlers = new Map<string, ResumeHandler>();
  const listeners = new Set<() => void>();
  let seq = 0;

  const notify = () => {
    for (const l of listeners) l();
  };

  const append = (runId: string, ev: Omit<ManagedRunEvent, 'timestamp'>): ManagedRun => {
    const updated = repo.append(runId, { ...ev, timestamp: new Date().toISOString() });
    notify();
    return updated;
  };

  const newRunId = () => {
    seq += 1;
    return `run-${Date.now().toString(36)}-${seq}`;
  };

  const spawn = (
    runId: string,
    agentName: string,
    operation: (reportProgress: (detail: Record<string, unknown>) => void, runId: string) => Promise<Record<string, unknown>>,
  ) => {
    const report = (detail: Record<string, unknown>) => {
      append(runId, { type: 'progressed', detail });
    };
    void (async () => {
      append(runId, { type: 'started', agentName });
      try {
        const result = await operation(report, runId);
        const cur = repo.get(runId);
        if (cur && (isRunWaiting(cur) || cur.status === 'failed')) return;
        append(runId, { type: 'succeeded', result });
      } catch (err) {
        append(runId, {
          type: 'failed',
          errorCode: 'AGENT_EXECUTION_FAILED',
          detail: { error: err instanceof Error ? err.message : String(err) },
        });
      }
    })();
  };

  const markWaiting: RunLifecycleManager['markWaiting'] = (runId, { failureCode, docId, reason = '' }) => {
    const agreement = approvals?.requestForFailure(failureCode, { runId, docId, reason }) ?? null;
    return append(runId, {
      type: 'waiting',
      status: agreement ? 'waiting_for_configuration' : 'waiting_for_approval',
      agreementId: agreement?.agreementId ?? null,
      errorCode: failureCode ?? null,
      docId: docId ?? null,
      detail: reason ? { reason } : undefined,
    });
  };

  const markFailed: RunLifecycleManager['markFailed'] = (runId, { errorCode, detail = '' }) =>
    append(runId, {
      type: 'failed',
      errorCode,
      detail: detail ? { error: detail } : undefined,
    });

  return {
    registerUseCase(name, handler) {
      handlers.set(name, handler);
    },

    async execute(agentName, operation, opts) {
      const runId = newRunId();
      if (opts?.runInput) repo.saveInput(runId, opts.runInput);
      append(runId, { type: 'started', agentName, traceId: opts?.traceId ?? null, docId: opts?.docId ?? null });
      const report = (detail: Record<string, unknown>) => {
        append(runId, { type: 'progressed', detail });
      };
      try {
        const result = await operation(report, runId);
        const cur = repo.get(runId);
        if (cur && (isRunWaiting(cur) || cur.status === 'failed')) {
          return { run: cur, result };
        }
        const finalRun = append(runId, { type: 'succeeded' });
        return { run: finalRun, result };
      } catch (err) {
        append(runId, {
          type: 'failed',
          errorCode: 'AGENT_EXECUTION_FAILED',
          detail: { error: err instanceof Error ? err.message : String(err) },
        });
        throw err;
      }
    },

    submit(agentName, operation, opts) {
      const runId = newRunId();
      if (opts?.runInput) repo.saveInput(runId, opts.runInput);
      const run = append(runId, { type: 'queued', agentName, docId: opts?.docId ?? null });
      spawn(runId, agentName, operation);
      return run;
    },

    async resume(runId) {
      const existing = repo.get(runId);
      if (!existing) return null;
      if (isRunTerminal(existing) && existing.errorCode !== INTERRUPTED_CODE) return existing;
      const input = repo.getInput(runId);
      if (!input) return existing;
      const handler = handlers.get(input.useCase);
      if (!handler) return existing;
      const resumed = append(runId, { type: 'resumed', docId: input.docId ?? null });
      spawn(runId, existing.agentName, (report) => handler(input.payload, report));
      return resumed;
    },

    markWaiting,
    markFailed,

    settleFailure(runId, { errorCode, docId, detail = '', reason = '', attempt = 1 }) {
      const decision = policy.decide(errorCode, attempt);
      if (decision === 'wait_for_configuration') {
        return markWaiting(runId, {
          failureCode: errorCode,
          docId,
          reason: reason || 'AI 공급자를 사용할 수 없어 사용자의 설정이 필요합니다.',
        });
      }
      return markFailed(runId, { errorCode, detail });
    },

    recordCost(runId, cost, meta) {
      const run = append(runId, { type: 'cost_recorded', cost });
      ledger?.record({
        runId,
        docId: run.docId ?? null,
        taskName: run.agentName,
        provider: meta.provider,
        model: meta.model,
        status: meta.status ?? 'SUCCESS',
        failureCode: meta.failureCode ?? null,
        durationSeconds: meta.durationSeconds ?? 0,
        cost,
      });
    },

    sweepOrphans() {
      const swept: ManagedRun[] = [];
      for (const run of repo.listUnfinished()) {
        if (isRunWaiting(run)) continue;
        swept.push(
          append(run.runId, {
            type: 'failed',
            errorCode: INTERRUPTED_CODE,
            detail: { error: '프로세스가 재시작되어 실행이 중단되었습니다.' },
          }),
        );
      }
      return swept;
    },

    get: (runId) => repo.get(runId),
    listAll: () => repo.listAll(),

    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
