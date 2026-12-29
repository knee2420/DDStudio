import './editorLook.css';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { defineCommand, ICommandService } from '../../../../platform/commands/common/commands';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { OpenSettings, registerSettingPage, registerSettingRow } from '../../../common/settingPages';
import { LOOK_AMOUNTS, LOOK_FONTS } from '../common/editorLook';
import { ApplyEditorLook } from './applyEditorLook';
import { FontPicker } from './fontPicker';
import { LookPreview } from './lookPreview';

const PAGE = 'blockEditor';
const title = '블록 에디터 외형';
const ShowEditorLook = defineCommand('blockEditor.look');

registerSettingPage({ id: PAGE, title, order: 11, header: LookPreview });
LOOK_FONTS.forEach(({ setting, detail }, index) => registerSettingRow(setting, { page: PAGE, section: '글꼴', order: index, detail, control: FontPicker }));
LOOK_AMOUNTS.forEach(({ setting, section, tab, detail, range }, index) => registerSettingRow(setting, { page: PAGE, section, tab, order: 10 + index, detail, range }));
registerAction(ShowEditorLook, { title, icon: 'settings', when: 'documentOpen', menus: [{ id: MenuId.DocumentMore, group: '1_view', order: 3 }] }, (accessor) => accessor.get(ICommandService).run(OpenSettings, { page: PAGE }));
windowContributions.register('editorLook', ApplyEditorLook, [ISettingsService]);
