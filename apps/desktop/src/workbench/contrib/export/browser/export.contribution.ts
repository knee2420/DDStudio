import { baseName } from '../../../../base/common/path';
import { isMarkdown, isOutline } from '../../../../editor/common/editorRegistry';
import { documentName } from '../../../../editor/common/linkResolver';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { registerOverlay } from '../../../browser/overlays';
import { IEditorService } from '../../../services/editor/common/editorService';
import { IDocumentIndex } from '../../../services/files/common/documentIndex';
import { registerExplorerAction } from '../../files/common/explorerExtensions';
import { ExportNow, ExportSetting, IExportService, OpenExport } from '../common/export';
import { ExportDialog } from './exportDialog';
import './exportService';

const canExport = (uri: string) => isMarkdown(uri) || isOutline(uri);
registerOverlay({ id: 'export', component: ExportDialog });

registerAction(OpenExport, { title: '내보내기…', icon: 'external', feature: 'export', when: 'documentOpen', keybinding: 'Ctrl+Alt+E', menus: [{ id: MenuId.DocumentMore, group: '5_export', order: 1 }, { id: MenuId.AppFile, group: '4_export', order: 1 }] }, async (accessor, input) => {
  const exporter = accessor.get(IExportService);
  const active = accessor.get(IEditorService).active.get()?.uri;
  let uris = input?.uris ?? (active ? [active] : []);
  if (input?.folder !== undefined) uris = [...uris, ...(await accessor.get(IDocumentIndex).all()).filter((uri) => uri.startsWith(`${input.folder}/`))];
  uris = [...new Set(uris)].filter(canExport).sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
  if (uris.length === 0) throw new AppError('invalid', '문서나 아웃라인을 고르세요');
  exporter.ask({ uris, title: input?.folder !== undefined ? baseName(input.folder) : documentName(uris[0]!) });
});
registerAction(ExportNow, { title: '바로 내보내기', feature: 'export', palette: false }, async (accessor, { uri, format }) => {
  const exporter = accessor.get(IExportService);
  const { paper, contents, extras } = accessor.get(ISettingsService).observe(ExportSetting).get();
  const made = await exporter.run(await exporter.prepare({ uris: [uri], title: documentName(uri) }, { paper, contents, extras }), format, 'beside');
  return { uri: made.uri! };
});
registerExplorerAction({
  id: OpenExport.id,
  label: '내보내기…',
  when: (items) => (items.length === 1 && items[0]!.isFolder) || items.every(({ id, isFolder }) => !isFolder && canExport(id)),
  input: (items) => (items[0]!.isFolder ? { uris: [], folder: items[0]!.id } : { uris: items.map(({ id }) => id) }),
});
