import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ILayoutService } from '../../../browser/layout';
import { registerView } from '../../../common/views';
import { IEditorService } from '../../../services/editor/common/editorService';
import { ISearchIndexService } from '../../../services/searchIndex/common/searchIndex';
import { FindInFiles } from '../../../common/search';
import { asked, SEARCH_VIEW } from '../common/search';
import { SearchView } from './searchView';

export const RebuildSearchIndex = defineCommand('search.rebuildIndex');
export const FindInDocument = defineCommand('document.find');

registerView({ id: SEARCH_VIEW, title: '찾기', icon: 'search', location: 'left', order: 2, component: SearchView });
registerAction(FindInFiles, { title: '폴더 전체에서 찾기', icon: 'search', keybinding: 'Ctrl+Shift+F', when: 'workspaceOpen', menus: [{ id: MenuId.AppEdit, group: '2_find', order: 2 }] }, (accessor, input) => {
  if (input) asked.set({ text: input.text });
  accessor.get(ILayoutService).showView(SEARCH_VIEW);
});
registerAction(RebuildSearchIndex, { title: '색인 다시 만들기', when: 'workspaceOpen', menus: [{ id: MenuId.Workspace, group: '2_index', order: 1 }] }, async (accessor) => {
  const notifications = accessor.get(INotificationService);
  await accessor.get(ISearchIndexService).rebuild();
  notifications.info('색인을 처음부터 다시 만듭니다. 그동안에도 찾을 수 있습니다');
});
registerAction(FindInDocument, { title: '문서에서 찾기', when: 'documentOpen', menus: [{ id: MenuId.AppEdit, group: '2_find', order: 1 }] }, (accessor) => {
  accessor.get(IEditorService).activeView.get()?.find();
});
