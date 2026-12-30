import './webViewer.css';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { ILayoutService } from '../../../browser/layout';
import { ShowWebPage } from '../../../common/links';
import { registerPanel } from '../../../common/views';
import { hostOf, toWebUrl, WEB_PANEL } from '../common/webViewer';
import { WebTab } from './webTab';
import './webTabsService';

registerPanel({ type: WEB_PANEL, title: '웹', icon: 'file', component: WebTab });
registerAction(ShowWebPage, { title: '웹 보기', icon: 'globe', feature: 'webViewer', when: 'workspaceOpen', menus: [{ id: MenuId.AppView, group: '3_graph', order: 2 }] }, async (accessor, input) => {
  const url = input ? toWebUrl(input.url) : '';
  if (url === null) throw new AppError('invalid', '웹 주소가 아닙니다');
  await accessor.get(ILayoutService).openTab({ type: WEB_PANEL, title: url ? hostOf(url) : '웹', params: { url }, beside: Boolean(input) });
});
