import type { BackendMeter } from '../../../../../platform/agentBackends/common/agentBackends';

const KINDS = [
  { id: 'requests', label: '남은 요청', unit: '번' },
  { id: 'tokens', label: '남은 토큰', unit: '토큰' },
] as const;

/** 답의 머리글에 실려 오는 짧은 동안의 남은 양. 서버가 싣지 않으면 없다 */
export function readRateMeters(headers: Readonly<Record<string, string>>): BackendMeter[] {
  const numberOf = (name: string): number | null => {
    const value = headers[name];
    return value !== undefined && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
  };
  return KINDS.flatMap(({ id, label, unit }) => {
    const remaining = numberOf(`x-ratelimit-remaining-${id}`);
    if (remaining === null) return [];
    const limit = numberOf(`x-ratelimit-limit-${id}`);
    return [{ id, label, unit, remaining, limit, usedPercent: limit ? (1 - remaining / limit) * 100 : null, resetsAt: null }];
  });
}
