import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useState } from 'react';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ListWebGrants, RevokeWebGrant, SignOutOfWeb, type WebGrant } from '../common/webCrawl';

/** 앞으로도 읽어도 된다고 한 사이트. 펼칠 때 받고, 여기서 거둔다 */
export function WebGrants() {
  const channel = useService(IWorkbenchChannel);
  const notifications = useService(INotificationService);
  const [isOpen, setOpen] = useState(false);
  const [grants, setGrants] = useState<readonly WebGrant[]>([]);
  const read = () => channel.call(ListWebGrants, {}).then(({ grants: found }) => setGrants(found));
  const act = (work: Promise<unknown>) => void work.then(read).catch((error: unknown) => notifications.error(error));
  useEffect(() => {
    if (isOpen) act(Promise.resolve());
  }, [isOpen]);
  return (
    <details className="app-web-grants" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>웹 허락과 로그인</summary>
      {grants.length === 0 && <p>늘 허락한 사이트가 없습니다</p>}
      {grants.map(({ site, signedIn }) => (
        <div key={`${site}:${signedIn}`}>
          <span>{site}{signedIn && <small> 내 계정으로</small>}</span>
          <Button size="xs" variant="ghost" aria-label={`${site} 허락 거두기`} onClick={() => act(channel.call(RevokeWebGrant, { site }))}>거두기</Button>
        </div>
      ))}
      <Button size="xs" variant="outline" onClick={() => act(channel.call(SignOutOfWeb, {}).then(() => notifications.info('웹에서 모두 로그아웃했습니다')))}>웹에서 모두 로그아웃</Button>
    </details>
  );
}
