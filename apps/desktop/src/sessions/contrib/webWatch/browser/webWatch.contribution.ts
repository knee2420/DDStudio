import './webWatch.css';
import { registerAction } from '../../../../platform/actions/common/actions';
import { ILayoutService } from '../../../../workbench/browser/layout';
import { registerPanel } from '../../../../workbench/common/views';
import { registerChatTray } from '../../../browser/chatExtensions';
import { WatchWeb, WEB_WATCH_PANEL } from '../common/webWatch';
import { WebWatchTab } from './webWatchTab';
import { WebWatchTray } from './webWatchTray';

const title = '지금 보는 화면';
registerChatTray({ id: 'webWatch', order: 4, component: WebWatchTray });
registerPanel({ type: WEB_WATCH_PANEL, title, icon: 'inspect', component: WebWatchTab });
registerAction(WatchWeb, { title: '에이전트가 보는 웹 화면 지켜보기', palette: false }, async (accessor, { taskId }) => {
  const layout = accessor.get(ILayoutService);
  const open = layout.tabs.get().find((tab) => tab.type === WEB_WATCH_PANEL && tab.params['taskId'] === taskId);
  if (open) layout.activateTab(open.id);
  else await layout.openTab({ type: WEB_WATCH_PANEL, title, params: { taskId }, beside: true });
});
