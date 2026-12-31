import { clashes, partsOf, touches } from './areas';
import { isJson } from './errors';
import type { Limits, Plan, PlanIssue, StepSpec } from './types';

const isAmount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0;

function limitIssues(limits: Limits | undefined, stepId: string | null, run?: Limits): PlanIssue[] {
  if (!limits) return [];
  const issues: PlanIssue[] = [];
  const amounts: [string, number | undefined, number | undefined][] = [
    ['시간', limits.timeMs, run?.timeMs],
    ...Object.entries(limits.spend ?? {}).map(([name, value]): [string, number, number | undefined] => [name, value, run?.spend?.[name]]),
  ];
  for (const [name, value, whole] of amounts) {
    if (value === undefined) continue;
    if (!isAmount(value)) issues.push({ code: 'bad_limit', stepId, message: `한도 「${name}」은 0 이상의 수여야 합니다` });
    else if (whole !== undefined && value > whole) issues.push({ code: 'over_run_limit', stepId, message: `「${stepId}」의 한도 「${name}」(${value})이 전체 한도(${whole})보다 큽니다` });
  }
  return issues;
}

/** 돌고 도는 길 하나. 없으면 null */
function findCycle(steps: readonly StepSpec[]): string[] | null {
  const after = new Map(steps.map((step) => [step.id, step.after ?? []]));
  const finished = new Set<string>();
  for (const { id: root } of steps) {
    // 계획이 길어도 넘치지 않게 되부르지 않고 돈다
    const path: { id: string; next: number }[] = [{ id: root, next: 0 }];
    const onPath = new Set([root]);
    while (path.length > 0) {
      const top = path.at(-1)!;
      const next = finished.has(top.id) ? undefined : after.get(top.id)?.[top.next++];
      if (next === undefined) {
        finished.add(top.id);
        onPath.delete(top.id);
        path.pop();
      } else if (onPath.has(next)) {
        return [...path.slice(path.findIndex(({ id }) => id === next)).map(({ id }) => id), next].reverse();
      } else if (!finished.has(next)) {
        onPath.add(next);
        path.push({ id: next, next: 0 });
      }
    }
  }
  return null;
}

/** 시작하기 전에 모두 찾아 한꺼번에 알린다 */
export function checkPlan(plan: Plan, { hasWorkspaces = true, maxSteps = 200 } = {}): PlanIssue[] {
  const issues: PlanIssue[] = limitIssues(plan.limits, null);
  const say = (code: PlanIssue['code'], stepId: string | null, message: string) => issues.push({ code, stepId, message });
  if (plan.maxRunning !== undefined && !(Number.isInteger(plan.maxRunning) && plan.maxRunning > 0)) say('bad_limit', null, '한꺼번에 도는 수는 1 이상의 정수여야 합니다');
  if (plan.steps.length > maxSteps) say('too_many', null, `일은 ${maxSteps}개까지입니다 (지금 ${plan.steps.length}개)`);

  const ids = new Set<string>();
  for (const { id } of plan.steps) {
    if (id === '') say('bad_id', id, '이름이 빈 일이 있습니다');
    else if (ids.has(id)) say('duplicate_id', id, `이름이 같은 일이 있습니다: ${id}`);
    ids.add(id);
  }
  for (const step of plan.steps) {
    const { id, after = [], when, writes = [], reads = [] } = step;
    if (!isJson(step)) say('not_json', id, `「${id}」에 저장할 수 없는 값이 있습니다`);
    for (const other of after) if (!ids.has(other)) say('unknown_step', id, `「${id}」이 기다리는 「${other}」이 없습니다`);
    if (when && !after.includes(when.step)) say('bad_condition', id, `「${id}」의 조건이 보는 「${when.step}」은 after에 있어야 합니다`);
    for (const path of [...reads, ...writes.map((area) => area.path)]) if (partsOf(path) === null) say('bad_area', id, `「${id}」의 경로가 바르지 않습니다: ${path}`);
    if (writes.length > 0 && !hasWorkspaces) say('no_workspaces', id, `「${id}」은 고치는 일인데 작업 공간이 없습니다`);
    issues.push(...limitIssues(step.limits, id, plan.limits));
  }
  const cycle = findCycle(plan.steps);
  if (cycle) say('cycle', cycle[0]!, `서로 기다립니다: ${cycle.join(' → ')}`);
  return issues;
}

export interface Overlap {
  steps: [string, string];
  /** apart: 차례로 돈다. merge: 함께 돌고 합칠 때 본다 */
  how: 'apart' | 'merge';
}

/** 차례가 정해지지 않은 일끼리 고치는 자리가 겹치는 곳. 시작하기 전에 보여 줄 때 쓴다 */
export function findOverlaps(plan: Plan): Overlap[] {
  const byId = new Map(plan.steps.map((step) => [step.id, step]));
  const above = new Map<string, Set<string>>();
  for (const { id } of plan.steps) {
    const found = new Set<string>();
    const left = [...(byId.get(id)?.after ?? [])];
    for (let next = left.pop(); next !== undefined; next = left.pop()) {
      if (found.has(next)) continue;
      found.add(next);
      left.push(...(byId.get(next)?.after ?? []));
    }
    above.set(id, found);
  }
  const claims = plan.steps.map(({ id, reads = [], writes = [] }) => ({ id, reads, writes }));
  return claims.flatMap((a, i) =>
    claims.slice(i + 1).flatMap((b): Overlap[] => {
      if (above.get(a.id)!.has(b.id) || above.get(b.id)!.has(a.id)) return [];
      if (clashes(a, b)) return [{ steps: [a.id, b.id], how: 'apart' }];
      return a.writes.some((one) => b.writes.some((other) => touches(one.path, other.path))) ? [{ steps: [a.id, b.id], how: 'merge' }] : [];
    }),
  );
}
