import type { Catalog, Plan } from '../contract/catalog';
import { ALLOWED, deny, type Decision } from '../contract/decision';
import type { Policy } from '../contract/provider';
import { policyMax } from './narrow';
import { lowestPlan, maxOf } from './resolve';

const fits = (max: number | null, count: number) => max === null || count <= max;

/** 지금 used개가 있을 때 add개를 더해도 되는가. 넘쳐 있어도 더하지 않으면 된다 */
export function decideLimit(catalog: Catalog, plan: Plan, policies: readonly Policy[], name: string, used: number, add: number): Decision {
  if (!catalog.limits.includes(name)) return deny({ code: 'name.unknown', name });
  // 셀 수 없는 수로는 문을 열지 않는다
  if (!Number.isInteger(used) || !Number.isInteger(add) || used < 0 || add < 0) throw new RangeError(`개수가 아니다: ${used} + ${add}`);
  if (add === 0) return ALLOWED;
  const byPolicy = policyMax(policies, name);
  if (!fits(byPolicy, used + add)) return deny({ code: 'policy.denied', name });
  const max = maxOf(plan, name);
  if (max === null || fits(max, used + add)) return ALLOWED;
  return deny({ code: 'limit.reached', name, used, max, needs: lowestPlan(catalog, (each) => fits(maxOf(each, name), used + add)) });
}

/** 이 요금제와 규칙에서 가질 수 있는 수. null은 제한 없음 */
export function effectiveMax(plan: Plan, policies: readonly Policy[], name: string): number | null {
  const maxes = [maxOf(plan, name), policyMax(policies, name)].filter((each) => each !== null);
  return maxes.length > 0 ? Math.min(...maxes) : null;
}
