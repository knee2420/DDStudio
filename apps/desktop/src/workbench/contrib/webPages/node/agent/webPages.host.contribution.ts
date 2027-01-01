import { Disposable } from '../../../../../base/common/lifecycle';
import { hostContributions } from '../../../../../platform/instantiation/common/contributions';
import { IWindowChannel } from '../../../../../platform/ipc/common/channels';
import { WatchWebPages } from '../../common/webPages';
import { IWebPagesHostService } from './webPagesHostService';
import './webPageTools';

/** 웹 도구를 아직 쓰지 않았어도 화면이 물으면 답한다 */
class WebWatchHost extends Disposable {
  constructor(channel: IWindowChannel, pages: IWebPagesHostService) {
    super();
    this.register(channel.handle(WatchWebPages, ({ taskId, pageId, imageWidth }) => pages.watch(taskId, pageId, imageWidth)));
  }
}
hostContributions.register('webWatch', WebWatchHost, [IWindowChannel, IWebPagesHostService]);
