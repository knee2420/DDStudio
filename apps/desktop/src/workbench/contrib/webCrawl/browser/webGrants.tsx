import { Button } from 'design-kit/core/inputs/button';
import { Disclosure } from 'design-kit/core/layout/collapsible';
import { useEffect, useState } from 'react';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ListWebGrants, RevokeWebGrant, SignOutOfWeb, WebGrantsChanged, type WebGrant, type WebGrantKind } from '../common/webCrawl';

const KIND_LABELS: Readonly<Record<WebGrantKind, string>> = {
  read: '읽기',
  inside: '로컬·사내망 열기',
  press: '묻지 않고 누르기',
  type: '묻지 않고 입력',
};

/** 앞으로도 읽거나 눌러도 된다고 한 사이트. 펼칠 때 받고, 여기서 거둔다 */
export function WebGrants() {
  const channel = useService(IWorkbenchChannel);
  const notifications = useService(INotificationService);
  const [isOpen, setOpen] = useState(false);
  const [grants, setGrants] = useState<readonly WebGrant[]>([]);
  const read = () => channel.call(ListWebGrants, {}).then(({ grants: found }) => setGrants(found));
  const act = (work: Promise<unknown>) => void work.then(read).catch((error: unknown) => notifications.error(error));
  useEffect(() => {
    if (!isOpen) return;
    act(Promise.resolve());
    const sub = channel.on(WebGrantsChanged, () => void read().catch(() => undefined));
    return () => sub.dispose();
  }, [isOpen, channel]);
  return (
    <Disclosure className="app-web-grants" open={isOpen} onOpenChange={setOpen} summary="웹 허락과 로그인">
      {grants.length === 0 && <p>항상 허용한 사이트가 없습니다</p>}
      {grants.map(({ kind, site, signedIn }) => (
        <div key={`${kind}:${site}:${signedIn}`}>
          <span>{site}</span>
          <small>{kind === 'read' && signedIn ? '내 계정으로 읽기' : KIND_LABELS[kind]}</small>
          <Button size="xs" variant="ghost" aria-label={`${site} ${kind === 'press' ? '누르기' : kind === 'read' ? '읽기' : KIND_LABELS[kind]} 허락 거두기`} onClick={() => act(channel.call(RevokeWebGrant, { kind, site }))}>거두기</Button>
        </div>
      ))}
      <Button size="xs" variant="outline" onClick={() => act(channel.call(SignOutOfWeb, {}).then(() => notifications.info('웹에서 모두 로그아웃했습니다')))}>웹에서 모두 로그아웃</Button>
    </Disclosure>
  );
}
