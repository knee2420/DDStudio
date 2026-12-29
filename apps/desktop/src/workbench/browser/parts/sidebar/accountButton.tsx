import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useObservable } from '../../../../base/browser/useObservable';
import { IAuthService } from '../../../../platform/auth/common/auth';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { planTitle } from '../../../../platform/entitlement/common/catalog';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ShowPlans } from '../../../services/accounts/common/accounts';

/** 지금 누구이고 어느 요금제인지. 누르면 계정 쪽이 열린다 */
export function AccountButton() {
  const { person } = useObservable(useService(IAuthService).info);
  const { plan } = useObservable(useService(IEntitlementService).state);
  const commands = useService(ICommandService);
  const label = person ? `계정 ${person.name} · ${planTitle(plan)}` : '로그인하지 않음';
  return (
    <Button variant="ghost" size="xs" className="app-account" title={label} aria-label={label} onClick={() => commands.run(ShowPlans)}>
      {person ? <Badge variant={plan === 'free' ? 'neutral' : 'accent'}>{planTitle(plan)}</Badge> : '로그인'}
    </Button>
  );
}
