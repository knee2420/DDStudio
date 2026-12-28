import './preferences.css';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { ILayoutService } from '../../../browser/layout';
import { OpenSettings } from '../../../common/settingPages';
import { registerPanel } from '../../../common/views';
import { SettingsTab } from './settingsTab';

const PANEL = 'settings';
const title = '설정';
registerPanel({ type: PANEL, title, icon: 'settings', singleton: true, component: SettingsTab });
registerAction(OpenSettings, { title, icon: 'settings', keybinding: 'Ctrl+,', when: 'workspaceOpen', menus: [{ id: MenuId.SidebarFooter, order: 2 }, { id: MenuId.AppFile, group: '9_app', order: 1 }] }, async (accessor, input) => {
  const layout = accessor.get(ILayoutService);
  const id = await layout.openTab({ type: PANEL, title });
  if (input?.page) layout.updateTab(id, { params: { page: input.page } });
});
