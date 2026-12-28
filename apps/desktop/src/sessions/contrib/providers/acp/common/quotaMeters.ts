import type { AcpQuotaPool } from 'agent-runtime/providers/acp';
import type { BackendMeter } from '../../../../../platform/agentBackends/common/agentBackends';

/** 구독의 남은 양. 묶음이 여럿이면 묶음의 이름을 앞에 붙인다 */
export function toBackendMeters(pools: readonly AcpQuotaPool[]): BackendMeter[] {
  return pools.flatMap(({ poolId, label: poolLabel, meters }) =>
    meters.map(({ meterId, label, usedPercent, used, limit, remaining, unit, resetsAt }) => {
      const left = remaining ?? (typeof limit === 'number' && typeof used === 'number' ? limit - used : null);
      const time = resetsAt ? Date.parse(resetsAt) : NaN;
      return {
        id: `${poolId}/${meterId}`,
        label: [pools.length > 1 ? (poolLabel ?? poolId) : null, label ?? meterId].filter(Boolean).join(' · '),
        usedPercent: usedPercent ?? (typeof limit === 'number' && limit > 0 && left !== null ? (1 - left / limit) * 100 : null),
        remaining: left,
        limit: limit ?? null,
        unit: unit ?? null,
        resetsAt: Number.isNaN(time) ? null : time,
      };
    }),
  );
}
