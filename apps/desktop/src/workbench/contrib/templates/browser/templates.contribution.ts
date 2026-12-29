import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { ILayoutService } from '../../../browser/layout';
import { registerPanel } from '../../../common/views';
import { registerExplorerAction } from '../../files/common/explorerExtensions';
import { CreateFromTemplateNow, ITemplatesService, OpenTemplates } from '../common/templates';
import './templatesService';
import { TemplatesTab } from './templatesTab';

const PANEL = 'templates';
const title = '틀로 새 문서';
registerPanel({ type: PANEL, title, icon: 'file', singleton: true, component: TemplatesTab });
registerAction(OpenTemplates, { title: `${title}…`, icon: 'file-plus', feature: 'templates', when: 'workspaceOpen', menus: [{ id: MenuId.AppFile, group: '1_open', order: 5 }] }, async (accessor, input) => {
  if (input) accessor.get(ITemplatesService).setFolder(input.folder);
  await accessor.get(ILayoutService).openTab({ type: PANEL, title });
});
registerAction(CreateFromTemplateNow, { title: '틀로 바로 만들기', feature: 'templates', palette: false }, async (accessor, { templateId, values, folder }) => ({ uris: await accessor.get(ITemplatesService).create(templateId, values, folder) }));
registerExplorerAction({ id: OpenTemplates.id, label: `${title}…`, when: (items) => items.length === 1 && items[0]!.isFolder, input: (items) => ({ folder: items[0]!.id }) });
