import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { LineWidthSetting, OutlineFilesSetting, RawTextSetting, ToggleRawText } from '../../../common/documentLook';
import { registerSettingRow } from '../../../common/settingPages';

registerAction(ToggleRawText, { title: '원문(Markdown) 보기', icon: 'file', when: 'documentOpen', menus: [{ id: MenuId.DocumentMore, group: '1_view', order: 2 }] }, (accessor) => {
  const settings = accessor.get(ISettingsService);
  settings.set(RawTextSetting, !settings.observe(RawTextSetting).get());
});
registerSettingRow(LineWidthSetting, { page: 'look', order: 5, detail: '글이 창의 끝까지 늘어지지 않게 가운데로 모읍니다' });
registerSettingRow(OutlineFilesSetting, {
  page: 'look', order: 6, detail: '불릿에 딸린 파일을 얼마나 크게 보일지',
  choices: [{ value: 'title', label: '이름만' }, { value: 'small', label: '작게' }, { value: 'large', label: '크게' }],
});
