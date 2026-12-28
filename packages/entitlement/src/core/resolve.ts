import type { Catalog, Plan } from '../contract/catalog';

/** `ai.source.analyze` → 자기, `ai.source`, `ai` 순서 */
export function lineage(name: string): string[] {
  const parts = name.split('.');
  return parts.map((_, index) => parts.slice(0, parts.length - index).join('.'));
}

/** 가장 가까운 곳에 적힌 것을 따른다. 어디에도 없으면 안 된다 */
export function hasFeature(plan: Plan, name: string): boolean {
  const written = lineage(name).find((each) => Object.hasOwn(plan.features, each));
  return written !== undefined && plan.features[written]!;
}

export const maxOf = (plan: Plan, name: string): number | null => (Object.hasOwn(plan.limits, name) ? plan.limits[name]! : 0);

/** 이것이 되는 가장 낮은 요금제 */
export const lowestPlan = ({ plans }: Catalog, fits: (plan: Plan) => boolean): string | null => plans.find(fits)?.id ?? null;
