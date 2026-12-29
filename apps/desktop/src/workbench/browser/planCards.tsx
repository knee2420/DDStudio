import { Badge } from 'design-kit/core/display/badge';
import { useObservable } from '../../base/browser/useObservable';
import { PLANS } from '../../platform/entitlement/common/catalog';
import { IEntitlementService } from '../../platform/entitlement/common/entitlement';
import { FEATURES } from '../../platform/entitlement/common/features';
import { useService } from '../../platform/instantiation/browser/serviceContext';

/** 요금제마다 무엇이 더 되는지 */
export function PlanCards({ highlight }: { highlight?: string }) {
  const { plan: mine } = useObservable(useService(IEntitlementService).state);
  return (
    <div className="app-plans">
      {PLANS.map(({ id, title, detail, only, limits }, index) => (
        <section key={id} className="app-plan" data-highlight={id === highlight || undefined} aria-label={`${title} 요금제`}>
          <h3>{title}{id === mine && <Badge variant="accent">지금</Badge>}</h3>
          <p>{detail}</p>
          <ul>
            {index > 1 && <li>{PLANS[index - 1]!.title}에서 되는 것 모두</li>}
            <li>작업 폴더 {limits.vaults === null ? '제한 없음' : `${limits.vaults}개`}</li>
            {only.map((name) => <li key={name}>{FEATURES[name]}</li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}
