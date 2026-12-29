import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { ReadingSetting, ToggleReading } from '../../../common/readingMode';

registerAction(ToggleReading, { title: '읽기 보기', icon: 'eye', when: 'documentOpen', keybinding: 'Ctrl+E', menus: [{ id: MenuId.DocumentMore, group: '1_view', order: 1 }] }, (accessor) => {
  const settings = accessor.get(ISettingsService);
  settings.set(ReadingSetting, !settings.observe(ReadingSetting).get());
});
