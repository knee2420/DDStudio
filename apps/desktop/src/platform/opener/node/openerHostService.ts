import { Disposable } from '../../../base/common/lifecycle';
import { hostContributions } from '../../instantiation/common/contributions';
import { AppError } from '../../ipc/common/appError';
import { IWindowChannel } from '../../ipc/common/channels';
import { INativeHost } from '../../native/common/nativeHost';
import { OpenLinkExternally } from '../common/opener';

const ALLOWED = new Set(['http:', 'https:', 'mailto:']);

class OpenerHost extends Disposable {
  constructor(channel: IWindowChannel, native: INativeHost) {
    super();
    this.register(
      channel.handle(OpenLinkExternally, async ({ url }) => {
        const address = URL.canParse(url) ? new URL(url) : null;
        // file:이나 다른 프로그램을 부르는 주소는 문서에 속아 열릴 수 있다
        if (!address || !ALLOWED.has(address.protocol)) throw new AppError('denied', '열 수 없는 주소입니다');
        await native.openExternal(address.href);
      }),
    );
  }
}
hostContributions.register('opener', OpenerHost, [IWindowChannel, INativeHost]);
