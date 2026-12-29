import { Button } from 'design-kit/core/inputs/button';
import { useObservable } from '../../base/browser/useObservable';
import { planTitle } from '../../platform/entitlement/common/catalog';
import { IEntitlementService, nameOfFeature } from '../../platform/entitlement/common/entitlement';
import type { Feature } from '../../platform/entitlement/common/features';
import { useService } from '../../platform/instantiation/browser/serviceContext';
import { Icon } from './icons';

/** 요금제에 없는 화면의 자리에 보인다 */
export function PlanNotice({ feature, detail }: { feature: Feature; detail: string }) {
  const entitlements = useService(IEntitlementService);
  const { needs, signedIn } = useObservable(entitlements.state);
  return (
    <div className="app-plan-notice" data-feature={feature}>
      <Icon name="lock" size={20} />
      <h3>{nameOfFeature(feature)}</h3>
      <p>{detail}</p>
      <p>{planTitle(needs[feature] ?? null)}부터 됩니다</p>
      <Button size="sm" variant="primary" onClick={() => entitlements.explain(feature)}>{signedIn ? '요금제 보기' : '로그인하기'}</Button>
    </div>
  );
}
