import { createEmptyOutline, serializeOutline } from 'editor-outline';
import { baseName } from '../../../../base/common/path';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { registerView } from '../../../common/views';
import { IEditorService } from '../../../services/editor/common/editorService';
import { IFileService } from '../../../services/files/common/fileService';
import { EXPLORER_VIEW, NewDocument, NewFolder, NewOutline, RevealInExplorer, TrashFiles } from '../common/explorer';
import { IExplorerService } from './explorerService';
import { ExplorerView } from './explorerView';

registerView({ id: EXPLORER_VIEW, title: '파일', icon: 'folder', location: 'left', order: 1, component: ExplorerView });

async function create(accessor: ServicesAccessor, folder: string | undefined, name: string, content: string) {
  const explorer = accessor.get(IExplorerService);
  const files = accessor.get(IFileService);
  const editors = accessor.get(IEditorService);
  const uri = await explorer.freeUri(folder ?? explorer.currentFolder, name);
  await files.write(uri, content, null);
  await editors.open({ uri, sourceId: null, anchor: null });
  void explorer.reveal(uri, { rename: true });
  return { uri };
}

const FILE = (order: number) => [{ id: MenuId.AppFile, group: '1_open', order }];
registerAction(NewDocument, { title: '새 문서', icon: 'file-plus', keybinding: 'Ctrl+N', when: 'workspaceOpen', menus: FILE(2) }, (accessor, input) => create(accessor, input?.folder, '새 문서.md', ''));
registerAction(NewOutline, { title: '새 아웃라인', icon: 'outline', when: 'workspaceOpen', menus: FILE(3) }, (accessor, input) => create(accessor, input?.folder, '새 아웃라인.outline', serializeOutline(createEmptyOutline('새 아웃라인'))));
registerAction(NewFolder, { title: '새 폴더', icon: 'folder-plus', when: 'workspaceOpen', menus: FILE(4) }, async (accessor, input) => {
  const explorer = accessor.get(IExplorerService);
  const files = accessor.get(IFileService);
  const uri = await explorer.freeUri(input?.folder ?? explorer.currentFolder, '새 폴더');
  await files.createFolder(uri);
  void explorer.reveal(uri, { rename: true });
  return { uri };
});
registerAction(TrashFiles, { title: '휴지통으로', icon: 'trash', palette: false }, async (accessor, { uris }) => {
  const notifications = accessor.get(INotificationService);
  await accessor.get(IFileService).trash(uris);
  notifications.info(uris.length === 1 ? `「${baseName(uris[0]!)}」을 휴지통으로 보냈습니다` : `${uris.length}개를 휴지통으로 보냈습니다`);
});
registerAction(RevealInExplorer, { title: '파일 목록에서 보기', icon: 'folder', when: 'documentOpen', menus: [{ id: MenuId.DocumentMore, group: '3_file', order: 1 }] }, async (accessor, input) => {
  const uri = input?.uri ?? accessor.get(IEditorService).active.get()?.uri;
  if (uri) await accessor.get(IExplorerService).reveal(uri);
});
