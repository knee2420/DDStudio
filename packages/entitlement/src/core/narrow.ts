import type { Policy } from '../contract/provider';
import { lineage } from './resolve';

export const isDenied = (policies: readonly Policy[], name: string): boolean => {
  const line = lineage(name);
  return policies.some(({ deny }) => deny.some((each) => line.includes(each)));
};

/** 여러 규칙 가운데 가장 작은 수. 적은 규칙이 없으면 null */
export function policyMax(policies: readonly Policy[], name: string): number | null {
  const written = policies.flatMap(({ limits }) => (Object.hasOwn(limits, name) ? [limits[name]!] : []));
  return written.length > 0 ? Math.min(...written) : null;
}
