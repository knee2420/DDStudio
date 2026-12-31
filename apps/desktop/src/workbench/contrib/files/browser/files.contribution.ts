import { blockNoteMediaKind } from 'editor-blocknote/light';
import { createEmptyOutline, serializeOutline } from 'editor-outline';
import { baseName, parentOf } from '../../../../base/common/path';
import { registerDocumentDrop } from '../../../../editor/browser/documentDrops';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { registerView } from '../../../common/views';
import { IEditorService } from '../../../services/editor/common/editorService';
import { IDocumentIndex } from '../../../services/files/common/documentIndex';
import { IFileService } from '../../../services/files/common/fileService';
import { AttachmentFolderSetting, AttachmentSetting, resolveAttachmentFolder } from '../../../services/files/common/attachments';
import { AttachmentFolderControl } from './attachmentFolderControl';
import { ITextFileService } from '../../../services/textfile/common/textfiles';
import { ILayoutService } from '../../../browser/layout';
import { registerTabDrop } from '../../../common/tabDrops';
import { registerOverlay } from '../../../browser/overlays';
import { registerSettingRow } from '../../../common/settingPages';
import './agentFiles';
import { CopyFilePath, DuplicateFile, EXPLORER_VIEW, FILES_DRAG_TYPE, ImportAsMarkdown, MoveFiles, NewDocument, NewFolder, NewOutline, RevealInExplorer, TrashFiles } from '../common/explorer';
import { ConvertFile } from '../common/fileConversion';
import { MoveDialog, moving } from './moveDialog';
import { IExplorerService } from './explorerService';
import { ExplorerView } from './explorerView';

registerView({ id: EXPLORER_VIEW, title: '파일', icon: 'folder', location: 'left', order: 1, component: ExplorerView });

const stripExt = (name: string) => name.replace(/\.[^./\\]+$/, '') || name;
const escapeAlt = (text: string) => text.replace(/[\\[\]]/g, '\\$&');
const wrapPath = (uri: string) => (/[\s()]/.test(uri) ? `<${uri}>` : uri);
const escapeAttr = (text: string) => text.replace(/["\\]/g, '\\$&');

async function dropItem(uri: string, index: IDocumentIndex): Promise<{ isBlock: boolean; markdown: string }> {
  const kind = blockNoteMediaKind(uri);
  if (kind === 'image') return { isBlock: true, markdown: `![${escapeAlt(stripExt(baseName(uri)))}](${wrapPath(uri)})` };
  if (kind === 'video') return { isBlock: true, markdown: `:::video {src="${escapeAttr(uri)}"} :::` };
  if (kind === 'audio') return { isBlock: true, markdown: `:::audio {src="${escapeAttr(uri)}" controls preload="metadata"} :::` };
  if (kind === 'pdf') return { isBlock: true, markdown: `:::pdf {src="${escapeAttr(uri)}"} :::` };
  return { isBlock: false, markdown: `[[${await index.linkTo(uri)}]]` };
}

/** BlockNote 지원 미디어는 해당 블록으로, 나머지(.md, .outline, 오피스, 기타 파일)는 백링크로 넣는다. Alt를 누르면 탭으로 연다 */
registerDocumentDrop({
  type: FILES_DRAG_TYPE,
  opensTab: true,
  read: async (accessor, data) => {
    const uris = (JSON.parse(data) as { id: string; isFolder: boolean }[]).flatMap(({ id, isFolder }) => (isFolder ? [] : [id]));
    if (uris.length === 0) {
      accessor.get(INotificationService).info('폴더는 글에 넣을 수 없습니다. 안의 파일을 골라 끌어 주세요.');
      return null;
    }
    const index = accessor.get(IDocumentIndex);
    const items = await Promise.all(uris.map((uri) => dropItem(uri, index)));
    return items.some(({ isBlock }) => isBlock) ? `\n\n${items.map(({ markdown }) => markdown).join('\n\n')}\n\n` : items.map(({ markdown }) => markdown).join(' ');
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
registerAction(ImportAsMarkdown, { title: '문서로 변환해 가져오기', icon: 'file-plus', feature: 'convert', palette: false }, async (accessor, { uri }) => {
  const explorer = accessor.get(IExplorerService);
  const editors = accessor.get(IEditorService);
  const notifications = accessor.get(INotificationService);
  const texts = accessor.get(ITextFileService);
  const channel = accessor.get(IWorkbenchChannel);
  const settings = accessor.get(ISettingsService);
  const folder = resolveAttachmentFolder(settings.observe(AttachmentSetting).get(), settings.observe(AttachmentFolderSetting).get());
  // 쓰던 글까지 담기게 먼저 저장한다
  if (texts.get(uri)) await texts.save(uri);
  const { uri: made, images } = await channel.call(ConvertFile, { uri, folder });
  await editors.open({ uri: made, sourceId: null, anchor: null });
  void explorer.reveal(made);
  notifications.info(`「${baseName(made)}」 문서로 변환했습니다`, images > 0 ? { detail: `안의 그림 ${images}개도 꺼내 두었습니다` } : {});
  return { uri: made };
});
registerSettingRow(AttachmentSetting, {
  page: 'documents',
  order: 5,
  detail: '새로 추가한 첨부 파일들이 이 기준 위치에 저장됩니다',
  choices: [
    { value: 'beside', label: '문서와 같은 폴더' },
    { value: 'under', label: '현재 폴더의 하위 폴더' },
    { value: 'folder', label: '지정된 폴더' },
    { value: 'root', label: '맨 위' },
  ],
});
registerSettingRow(AttachmentFolderSetting, {
  page: 'documents',
  order: 6,
  detail: '예: 현재 문서가 "보관함/folder"에 있고 폴더 이름을 "이미지"로 적으면 "보관함/folder/이미지"(지정된 폴더면 "이미지")에 저장됩니다',
  control: AttachmentFolderControl,
});
