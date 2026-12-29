import type { Identity } from 'auth';
import { PLANS, type PlanId } from '../../entitlement/common/catalog';

/** 요금제마다 하나씩. 서버 없이 등급을 바꿔 보는 데 쓴다. 설치한 앱에서는 이 계정으로 들어갈 길이 없다 */
const PREFIX = 'dev:';
export const devAccounts: readonly { id: string; label: string; identity: Identity }[] = PLANS.map(({ id, title }) => ({
  id,
  label: `${title} 계정`,
  identity: { userId: `${PREFIX}${id}`, name: `${title} 시험 계정`, email: null, team: null, role: null },
}));
export const devPlanOf = (userId: string): PlanId | null => PLANS.find(({ id }) => `${PREFIX}${id}` === userId)?.id ?? null;
