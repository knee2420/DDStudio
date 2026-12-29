import { Button } from 'design-kit/core/inputs/button';
import { Dialog } from 'design-kit/core/overlays/dialog';
import { useObservable } from '../../../../base/browser/useObservable';
import { ObservableValue } from '../../../../base/common/observable';
import { registerAction } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { OpenLinkExternally } from '../../../../platform/opener/common/opener';
import { registerOverlay } from '../../../browser/overlays';
import { OpenLink, ShowWebPage } from '../../../common/links';

const asking = new ObservableValue<string | null>(null);

/** 보이는 글과 실제 주소가 다를 수 있으므로 전체 주소를 보이고 연다 */
function OpenLinkDialog() {
  const channel = useService(IWorkbenchChannel);
  const notifications = useService(INotificationService);
  const commands = useService(ICommandService);
  const url = useObservable(asking);
  const open = () => {
    asking.set(null);
    channel.call(OpenLinkExternally, { url: url! }).catch((error: unknown) => notifications.error(error));
  };
  return (
    <Dialog.Root open={url !== null} onOpenChange={(isOpen) => !isOpen && asking.set(null)}>
      <Dialog.Portal>
        <Dialog.Backdrop />
        <Dialog.Viewport><Dialog.Popup>
          <Dialog.Title>웹 페이지를 열까요?</Dialog.Title>
          <Dialog.Description style={{ wordBreak: 'break-all' }}>{url}</Dialog.Description>
          <Dialog.Footer>
            <Dialog.Close render={<Button variant="ghost" />}>취소</Dialog.Close>
            <Button variant="outline" onClick={() => { asking.set(null); commands.run(ShowWebPage, { url: url! }); }}>앱에서 보기</Button>
            <Button variant="primary" onClick={open}>브라우저에서 열기</Button>
          </Dialog.Footer>
        </Dialog.Popup></Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
registerOverlay({ id: 'openLink', component: OpenLinkDialog });
registerAction(OpenLink, { title: '웹 페이지 열기', palette: false }, (_, { url }) => asking.set(url));
