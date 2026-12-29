import { extractTemplateDraft } from 'template-engine';
import { baseName } from '../../../../base/common/path';
import { isMarkdown } from '../../../../editor/common/editorRegistry';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { ILayoutService } from '../../../browser/layout';
import { registerSettingRow } from '../../../common/settingPages';
import { registerPanel, registerView } from '../../../common/views';
import { IEditorService } from '../../../services/editor/common/editorService';
import { ITextFileService } from '../../../services/textfile/common/textfiles';
import { registerExplorerAction } from '../../files/common/explorerExtensions';
import {
  CreateFromTemplateNow,
  ITemplatesService,
  OpenTemplateAuthor,
  OpenTemplateHub,
  OpenTemplates,
  SaveAsTemplate,
  TemplateFolderSetting,
  TEMPLATES_PANEL,
  TEMPLATES_VIEW,
} from '../common/templates';
import './templatesService';
import { TemplatesSidebar } from './templatesSidebar';
import { TemplatesTab } from './templatesTab';

const title = '틀 허브';

registerView({ id: TEMPLATES_VIEW, title: '틀', icon: 'layout', location: 'left', order: 4, component: TemplatesSidebar });
registerPanel({ type: TEMPLATES_PANEL, title, singleton: true, component: TemplatesTab });
registerSettingRow(TemplateFolderSetting, {
  page: 'documents',
  order: 9,
  detail: '작업 폴더 안에서 나만의 틀을 두고 불러올 경로',
  choices: [
    { value: '.ddstudio/templates', label: '.ddstudio/templates (기본)' },
    { value: 'templates', label: 'templates' },
  ],
});

registerAction(
  OpenTemplates,
  { title: '틀로 새 문서…', icon: 'layout', feature: 'templates', when: 'workspaceOpen', menus: [{ id: MenuId.AppFile, group: '1_open', order: 5 }] },
  async (accessor, input) => {
    const service = accessor.get(ITemplatesService);
    if (input?.folder !== undefined) service.setFolder(input.folder);
    if (input?.templateId !== undefined) service.select(input.templateId, input.mode ?? 'use');
    else if (input?.mode) service.setMode(input.mode);
    await accessor.get(ILayoutService).openTab({ type: TEMPLATES_PANEL, title });
  },
);

registerAction(
  OpenTemplateHub,
  { title: '틀 허브 열기', icon: 'grid', feature: 'templates', when: 'workspaceOpen', menus: [{ id: MenuId.AppView, group: '2_views', order: 4 }] },
  async (accessor) => {
    accessor.get(ITemplatesService).setMode('hub');
    await accessor.get(ILayoutService).openTab({ type: TEMPLATES_PANEL, title });
  },
);

registerAction(
  OpenTemplateAuthor,
  { title: '새 틀 만들기…', icon: 'pencil', feature: 'templates', when: 'workspaceOpen' },
  async (accessor, input) => {
    const service = accessor.get(ITemplatesService);
    if (!input?.templateId && !input?.fromUri) service.setAuthorDraft(null);
    service.setMode('author');
    await accessor.get(ILayoutService).openTab({ type: TEMPLATES_PANEL, title });
  },
);

registerAction(
  SaveAsTemplate,
  { title: '이 문서를 틀로 저장…', icon: 'layout', feature: 'templates', when: 'documentOpen', menus: [{ id: MenuId.DocumentMore, group: '3_file', order: 4 }] },
  async (accessor) => {
    const uri = accessor.get(IEditorService).active.get()?.uri;
    const text = uri ? accessor.get(ITextFileService).get(uri)?.text : undefined;
    if (!uri || text === undefined || !isMarkdown(uri)) throw new AppError('invalid', 'Markdown 문서를 열고 하세요');
    const draft = extractTemplateDraft({ title: baseName(uri), markdown: text });
    const service = accessor.get(ITemplatesService);
    service.setAuthorDraft({
      kitId: 'my-kit',
      kitTitle: '내 틀',
      templateSlug: draft.title,
      title: draft.title,
      description: draft.description,
      tags: [],
      inputs: draft.inputs,
      criteria: [],
      guide: '',
      body: draft.body,
      filename: draft.filename,
    });
    service.setMode('author');
    await accessor.get(ILayoutService).openTab({ type: TEMPLATES_PANEL, title });
  },
);

registerAction(CreateFromTemplateNow, { title: '틀로 바로 만들기', feature: 'templates', palette: false }, async (accessor, { templateId, values, folder }) => ({
  uris: await accessor.get(ITemplatesService).create(templateId, values, folder),
}));

registerExplorerAction({
  id: OpenTemplates.id,
  label: '틀로 새 문서…',
  when: (items) => items.length === 1 && items[0]!.isFolder,
  input: (items) => ({ folder: items[0]!.id, mode: 'hub' as const }),
});
