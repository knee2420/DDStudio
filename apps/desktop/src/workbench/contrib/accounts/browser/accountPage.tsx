import { Button } from 'design-kit/core/inputs/button';
import { useObservable } from '../../../../base/browser/useObservable';
import { IAuthService } from '../../../../platform/auth/common/auth';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { planTitle } from '../../../../platform/entitlement/common/catalog';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ProfileForm } from './profileForm';
import { PlanCards } from '../../../browser/planCards';
import { SignInAccount, SignOutAccount } from '../../../services/accounts/common/accounts';

/** 누구로 들어와 있는지, 무엇이 되는지 */
export function AccountPage() {
  const auth = useService(IAuthService);
  const commands = useService(ICommandService);
  const { status, expired, person, canEdit, isRemembered, available, devAccounts } = useObservable(auth.info);
  const { plan } = useObservable(useService(IEntitlementService).state);
  return (
    <div className="app-account-page">
      <h2>계정과 요금제</h2>
      {person ? (
        <>
          <div className="app-account-row">
            <p><b>{person.name}</b> · {planTitle(plan)}{person.team && ` · ${person.team}`}</p>
            <Button size="sm" variant="outline" onClick={() => commands.run(SignOutAccount)}>로그아웃</Button>
          </div>
          <ProfileForm key={person.userId} person={person} canEdit={canEdit} isRemembered={isRemembered} plan={planTitle(plan)} />
        </>
      ) : (
        <>
          <p>{expired ? '로그인이 풀렸습니다. 다시 로그인하세요.' : '로그인하지 않아도 문서를 열고, 쓰고, 저장할 수 있습니다.'}</p>
          {!available && <p role="status">아직 로그인할 수 있는 서버가 없습니다</p>}
          {status === 'signing_in' && <Button size="sm" variant="ghost" onClick={() => void auth.cancelSignIn()}>로그인 그만두기</Button>}
          {devAccounts.length > 0 && (
            <section>
              <div className="app-account-row" role="group" aria-label="개발용 계정">
                {devAccounts.map(({ id, label }) => <Button key={id} size="sm" variant="outline" disabled={status === 'signing_in'} onClick={() => commands.run(SignInAccount, { devAccount: id })}>{label}</Button>)}
              </div>
              <small>개발 중에만 보이는 계정입니다. 요금제마다 무엇이 달라지는지 볼 때 씁니다</small>
            </section>
          )}
        </>
      )}
      <PlanCards highlight={plan} />
    </div>
  );
}
