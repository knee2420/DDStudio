import { createEmptyOutline, serializeOutline } from 'editor-outline';
import { baseName, parentOf } from '../../../../base/common/path';
import { registerDocumentDrop } from '../../../../editor/browser/documentDrops';
import { isMarkdown, isOutline } from '../../../../editor/common/editorRegistry';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { registerView } from '../../../common/views';
import { IEditorService } from '../../../services/editor/common/editorService';
import { IDocumentIndex } from '../../../services/files/common/documentIndex';
import { IFileService } from '../../../services/files/common/fileService';
import { AttachmentSetting } from '../../../services/files/common/attachments';
import { ILayoutService } from '../../../browser/layout';
import { registerTabDrop } from '../../../common/tabDrops';
import { registerOverlay } from '../../../browser/overlays';
import { registerSettingRow } from '../../../common/settingPages';
import { CopyFilePath, DuplicateFile, EXPLORER_VIEW, FILES_DRAG_TYPE, MoveFiles, NewDocument, NewFolder, NewOutline, RevealInExplorer, TrashFiles } from '../common/explorer';
import { MoveDialog, moving } from './moveDialog';
import { IExplorerService } from './explorerService';
import { ExplorerView } from './explorerView';

registerView({ id: EXPLORER_VIEW, title: '파일', icon: 'folder', location: 'left', order: 1, component: ExplorerView });

/** 문서는 링크로, 나머지는 보이도록 넣는다. Alt를 누르고 놓으면 그 칸에서 연다 */
registerDocumentDrop({
  type: FILES_DRAG_TYPE,
  leavesEdge: true,
  read: async (accessor, data, { alt }) => {
    const uris = (JSON.parse(data) as { id: string; isFolder: boolean }[]).flatMap(({ id, isFolder }) => (isFolder ? [] : [id]));
    if (alt) {
      for (const uri of uris) await accessor.get(IEditorService).open({ uri, sourceId: null, anchor: null });
      return null;
    }
    const index = accessor.get(IDocumentIndex);
    const links = await Promise.all(uris.map(async (uri) => ({ isEmbed: !isMarkdown(uri) && !isOutline(uri), link: `[[${await index.linkTo(uri)}]]` })));
    return links.some(({ isEmbed }) => isEmbed) ? `\n\n${links.map(({ isEmbed, link }) => (isEmbed ? `!${link}` : link)).join('\n\n')}\n\n` : links.map(({ link }) => link).join(' ');
  },
});

registerTabDrop({
  type: FILES_DRAG_TYPE,
  open: async (accessor, data, place) => {
    const editors = accessor.get(IEditorService);
    const notifications = accessor.get(INotificationService);
    const uris = (JSON.parse(data) as { id: string; isFolder: boolean }[]).flatMap(({ id, isFolder }) => (isFolder ? [] : [id]));
    let to = place;
    try {
      // 나눠서 열면 나머지는 새로 생긴 그 칸에 모은다
      for (const uri of uris) {
        await editors.open({ uri, sourceId: null, anchor: null }, { place: to });
        const groupId = accessor.get(ILayoutService).activeTab.get()?.group;
        to = { direction: 'within', ...(groupId !== undefined && { groupId }) };
      }
    } catch (error) {
      notifications.error(error, '열지 못했습니다');
    }
  },
});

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

registerOverlay({ id: 'moveFiles', component: MoveDialog });
registerAction(DuplicateFile, { title: '사본 만들기', palette: false }, async (accessor, { uri }) => {
  const explorer = accessor.get(IExplorerService);
  const files = accessor.get(IFileService);
  const to = await explorer.freeUri(parentOf(uri), baseName(uri));
  await files.copy(uri, to);
  void explorer.reveal(to, { rename: true });
  return { uri: to };
});
registerAction(MoveFiles, { title: '다른 폴더로 옮기기…', palette: false }, (_, { uris }) => moving.set(uris));
registerAction(CopyFilePath, { title: '경로 복사', icon: 'copy', when: 'documentOpen', menus: [{ id: MenuId.DocumentMore, group: '3_file', order: 2 }] }, async (accessor, input) => {
  const notifications = accessor.get(INotificationService);
  const uri = input?.uri ?? accessor.get(IEditorService).active.get()?.uri;
  if (!uri) return;
  await navigator.clipboard.writeText(uri);
  notifications.info('경로를 복사했습니다', { detail: uri });
});
registerSettingRow(AttachmentSetting, {
  page: 'documents', order: 5, detail: '글에 붙여 넣거나 끌어 놓은 파일을 이곳에 복사합니다',
  choices: [{ value: 'obsidian', label: '옵시디언 설정을 따름' }, { value: 'root', label: '맨 위' }, { value: 'folder', label: 'attachments 폴더' }, { value: 'beside', label: '문서와 같은 폴더' }, { value: 'under', label: '문서 아래 attachments' }],
});
