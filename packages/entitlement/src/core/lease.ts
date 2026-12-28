import type { Grant } from '../contract/provider';

/** 시계가 서로 조금 다른 것은 봐준다 */
const CLOCK_SLACK_MS = 5 * 60_000;

/** fresh: 기한 안, grace: 기한은 지났지만 봐주는 동안, expired: 더는 믿지 않는다 */
export type LeaseState = 'fresh' | 'grace' | 'expired';

export function leaseOf(grant: Grant, now: number, graceMs: number): LeaseState {
  // 시계를 뒤로 돌려 기한을 늘리는 것을 막는다
  if (now < grant.issuedAt - CLOCK_SLACK_MS) return 'expired';
  if (grant.validUntil === null || now <= grant.validUntil) return 'fresh';
  return now <= grant.validUntil + graceMs ? 'grace' : 'expired';
}
