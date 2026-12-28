import { z } from 'zod';
import { defineCommand } from '../../../platform/commands/common/commands';
import { MenuId, registerAction } from '../../../platform/actions/common/actions';
import { defineSetting, ISettingsService } from '../../../platform/settings/common/settings';
import { registerSettingRow } from '../../common/settingPages';
import { ILayoutService } from '../layout';

export const ToggleLeft = defineCommand('sidebar.toggleLeft');
export const ToggleRight = defineCommand('sidebar.toggleRight');
export const SplitRight = defineCommand('tab.splitRight');
export const SplitDown = defineCommand('tab.splitDown');
export const ReopenTab = defineCommand('tab.reopen');
export const ToggleTheme = defineCommand('view.toggleTheme');

export const ThemeSetting = defineSetting({ key: 'appearance.theme', title: '화면의 밝기', schema: z.enum(['system', 'light', 'dark']), initial: 'light' as 'system' | 'light' | 'dark' });
registerSettingRow(ThemeSetting, { page: 'look', order: 1, detail: '「컴퓨터를 따름」이면 윈도우의 밝기 설정을 따라갑니다', choices: [{ value: 'light', label: '밝게' }, { value: 'dark', label: '어둡게' }, { value: 'system', label: '컴퓨터를 따름' }] });

const VIEW = (order: number) => [{ id: MenuId.AppView, group: '1_layout', order }];
registerAction(ToggleLeft, { title: '왼쪽 사이드바 접기 · 펼치기', icon: 'panel-left', keybinding: 'Ctrl+B', when: '!editorFocus', menus: VIEW(1) }, (accessor) => accessor.get(ILayoutService).toggleLeft());
registerAction(ToggleRight, { title: '오른쪽 칸 접기 · 펼치기', icon: 'panel-right', keybinding: 'Ctrl+Alt+B', menus: [...VIEW(2), { id: MenuId.Ribbon, group: '9_app', order: 0 }] }, (accessor) => accessor.get(ILayoutService).toggleRight());
registerAction(ReopenTab, { title: '방금 닫은 탭 다시 열기', keybinding: 'Ctrl+Shift+T', menus: [{ id: MenuId.AppFile, group: '4_close', order: 2 }] }, (accessor) => accessor.get(ILayoutService).reopenTab());
registerAction(SplitRight, { title: '오른쪽으로 나누기', keybinding: 'Ctrl+\\', when: 'tabOpen', menus: VIEW(3) }, (accessor) => {
  const layout = accessor.get(ILayoutService);
  const tab = layout.activeTab.get();
  if (tab) layout.splitTab(tab.id, 'right');
});
registerAction(SplitDown, { title: '아래로 나누기', keybinding: 'Ctrl+Shift+\\', when: 'tabOpen', menus: VIEW(4) }, (accessor) => {
  const layout = accessor.get(ILayoutService);
  const tab = layout.activeTab.get();
  if (tab) layout.splitTab(tab.id, 'below');
});
registerAction(ToggleTheme, { title: '밝게 · 어둡게', icon: 'sun-moon', menus: [{ id: MenuId.AppView, group: '2_look', order: 1 }, { id: MenuId.Ribbon, group: '9_app', order: 1 }] }, (accessor) => {
  const settings = accessor.get(ISettingsService);
  settings.set(ThemeSetting, document.documentElement.dataset['theme'] === 'dark' ? 'light' : 'dark');
});
