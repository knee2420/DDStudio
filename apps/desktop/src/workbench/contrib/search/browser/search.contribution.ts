import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { ILayoutService } from '../../../browser/layout';
import { registerView } from '../../../common/views';
import { IEditorService } from '../../../services/editor/common/editorService';
import { SearchView } from './searchView';

const SEARCH_VIEW = 'search';
export const FindInFiles = defineCommand('search.show');
export const FindInDocument = defineCommand('document.find');

registerView({ id: SEARCH_VIEW, title: '찾기', icon: 'search', location: 'left', order: 2, component: SearchView });
registerAction(FindInFiles, { title: '폴더 전체에서 찾기', icon: 'search', keybinding: 'Ctrl+Shift+F', when: 'workspaceOpen', menus: [{ id: MenuId.AppEdit, group: '2_find', order: 2 }] }, (accessor) => accessor.get(ILayoutService).showView(SEARCH_VIEW));
registerAction(FindInDocument, { title: '문서에서 찾기', when: 'documentOpen', menus: [{ id: MenuId.AppEdit, group: '2_find', order: 1 }] }, (accessor) => {
  accessor.get(IEditorService).activeView.get()?.find();
});
