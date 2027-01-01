import type { Decision } from 'entitlement';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import type { Feature, Limit } from './features';

/**
 * 지금 로그인한 사람에게 무엇이 되는지 답하기만 한다. 막는 일은 `platform/pipeline`이 하고, 여기에 묻는 것도 거기뿐이다.
 * 기능에서 막으려면 contract나 도구에 `feature`를 적거나 `IRequestPipeline`을 지난다
 */
export const IEntitlementHostService = createServiceIdentifier<IEntitlementHostService>('entitlementHostService');
export interface IEntitlementHostService {
  /** 지금 로그인한 사람의 요금제를 알 때까지 */
  readonly ready: Promise<void>;
  check(feature: Feature): Decision;
  /** used개가 있을 때 하나를 더해도 되는지 */
  checkRoom(limit: Limit, used: number): Decision;
}
