import { PlanError } from './errors';
import { checkPlan } from './plan';
import { execute } from './execute';
import { newRun, reopen } from './state';
import type { Orchestration, OrchestrationOptions, Plan, RunHandle, RunState } from './types';

/** 계획을 차례와 자리에 맞게 돌린다. 일을 하는 법과 고친 것을 합치는 법은 밖에서 받는다 */
export function createOrchestration(options: OrchestrationOptions): Orchestration {
  const running = new Set<string>();
  const check = (plan: Plan) => checkPlan(plan, { hasWorkspaces: options.workspaces !== undefined, maxSteps: options.maxSteps });
  const begin = (state: RunState, resumed: boolean): RunHandle => {
    const issues = check(state.plan);
    if (issues.length > 0) throw new PlanError(issues);
    if (running.has(state.id)) throw new Error(`이미 돌고 있습니다: ${state.id}`);
    running.add(state.id);
    const handle = execute(state, options, resumed);
    const forget = () => void running.delete(state.id);
    handle.done.then(forget, forget);
    return handle;
  };
  return {
    check,
    start(plan, { id }) {
      // 저장할 수 없는 값은 복사하기 전에 알린다
      const issues = check(plan);
      if (issues.length > 0) throw new PlanError(issues);
      return begin(newRun(id, plan), false);
    },
    resume(state, resumeOptions = {}) {
      if (state.v !== 1) throw new Error(`모르는 저장 모양: ${String(state.v)}`);
      return begin(reopen(state, resumeOptions), true);
    },
  };
}
