import './upgradeDialog.css';
import { Button } from 'design-kit/core/inputs/button';
import { Dialog } from 'design-kit/core/overlays/dialog';
import { useEffect, useRef, useState } from 'react';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { PLANS, planTitle } from '../../../../platform/entitlement/common/catalog';
import { IEntitlementService, type Blocked } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ShowPlans } from '../../../services/accounts/common/accounts';
import { PlanCards } from '../../planCards';

/** 요금제에 막혔을 때. 어느 요금제부터 되는지 알린다 */
export function UpgradeDialog() {
  const entitlements = useService(IEntitlementService);
  const commands = useService(ICommandService);
  const [blocked, setBlocked] = useState<Blocked | null>(null);
  // 닫히는 동안에도 글이 남아 있어야 한다
  const last = useRef<Blocked | null>(null);
  if (blocked) last.current = blocked;
  useEffect(() => {
    const block = entitlements.onDidBlock(setBlocked);
    // 그사이 등급이 바뀌었으면 막힌 것이 풀렸을 수 있다
    const change = entitlements.state.onDidChange(() => setBlocked(null));
    return () => {
      block.dispose();
      change.dispose();
    };
  }, [entitlements]);
  const shown = last.current;
  return (
    <Dialog.Root open={blocked !== null} onOpenChange={(open) => !open && setBlocked(null)}>
      <Dialog.Portal>
        <Dialog.Backdrop />
        <Dialog.Viewport>
          <Dialog.Popup className="app-upgrade">
            <Dialog.Title>{shown?.title}</Dialog.Title>
            <Dialog.Description>
              {shown?.needs ? `「${planTitle(shown.needs)}」부터 됩니다. ` : ''}
              {shown?.signedIn ? '이미 만든 것은 그대로 있고, 계속 볼 수 있습니다.' : '먼저 로그인하세요. 로그인하지 않아도 문서를 쓰고 저장할 수 있습니다.'}
            </Dialog.Description>
            <PlanCards highlight={shown?.needs ?? PLANS[1]!.id} />
            <Dialog.Footer>
              <Dialog.Close render={<Button variant="ghost" />}>닫기</Dialog.Close>
              <Button
                variant="primary"
                onClick={() => {
                  setBlocked(null);
                  commands.run(ShowPlans);
                }}
              >
                {shown?.signedIn ? '요금제 보기' : '로그인하기'}
              </Button>
            </Dialog.Footer>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
