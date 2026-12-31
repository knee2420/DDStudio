import { PlanError } from './errors';
import type { Limits, Plan, RunState, RunStatus, StepSpec, StepState, StepStatus } from './types';

const SETTLED = new Set<StepStatus>(['done', 'bypassed', 'failed', 'blocked', 'cancelled']);
export const isSettled = ({ status }: { status: StepStatus }): boolean => SETTLED.has(status);
/** 뒤의 일이 그대로 가도 되는지 */
export const isFine = ({ status }: { status: StepStatus }): boolean => status === 'done' || status === 'bypassed';

export const newStep = (spec: StepSpec, addedBy: string | null = null): StepState => ({
  id: spec.id,
  status: 'waiting',
  waitingFor: null,
  attempts: 0,
  writes: structuredClone(spec.writes ?? []),
  workspaceId: null,
  failure: null,
  conflicts: [],
  changed: [],
  spent: {},
  timeMs: 0,
  addedBy,
  startedAt: null,
  finishedAt: null,
});

export const newRun = (id: string, plan: Plan): RunState => ({
  v: 1,
  id,
  status: 'running',
  failure: null,
  plan: structuredClone(plan),
  steps: plan.steps.map((spec) => newStep(spec)),
  spent: {},
  timeMs: 0,
});

/** 모두 끝났을 때의 이름. 하나라도 안 되었으면 done이라고 하지 않는다 */
export function finalStatus(steps: readonly StepState[]): RunStatus {
  if (steps.every(isFine)) return 'done';
  return steps.some(({ status }) => status === 'done') ? 'partial' : 'failed';
}

/** 이어서 할 수 있는 모습으로 되돌린다. 합치던 것은 그대로 두어 다시 합치게 한다 */
export function reopen(saved: RunState, { again = [], limits }: { again?: readonly string[]; limits?: Limits }): RunState {
  const state = structuredClone(saved);
  const unknown = again.filter((id) => !state.steps.some((step) => step.id === id));
  if (unknown.length > 0) throw new PlanError(unknown.map((id) => ({ code: 'unknown_step', stepId: id, message: `다시 할 「${id}」이 없습니다` })));
  Object.assign(state, { status: 'running', failure: null });
  if (limits) state.plan.limits = structuredClone(limits);
  const specs = new Map(state.plan.steps.map((spec) => [spec.id, spec]));
  const reset = (step: StepState) => Object.assign(step, { ...newStep(specs.get(step.id)!, step.addedBy), attempts: step.attempts, spent: step.spent, timeMs: step.timeMs, writes: step.writes });

  for (const step of state.steps) {
    // 겹쳐서 다시 하기로 하고 작업 공간을 버렸다
    if (step.status === 'conflict' && step.workspaceId === null) reset(step);
    if (step.status !== 'running') continue;
    if (specs.get(step.id)!.once) Object.assign(step, { status: 'failed', finishedAt: Date.now(), failure: { code: 'interrupted', message: '하던 도중 앱이 꺼졌습니다. 됐는지 알 수 없습니다' } });
    else reset(step);
  }
  // 다시 하는 일의 결과를 받는 일도 모두 다시 한다. 옛 결과로 만든 것이 남지 않게 한다
  const byId = new Map(state.steps.map((step) => [step.id, step]));
  const redo = new Set(again.filter((id) => isSettled(byId.get(id)!) && !isFine(byId.get(id)!)));
  for (const id of redo) for (const spec of state.plan.steps) if (spec.after?.includes(id)) redo.add(spec.id);
  for (const id of redo) Object.assign(reset(byId.get(id)!), { timeMs: 0, spent: {} });
  return state;
}
