import type { Uri } from 'contracts';
import { defineCommand } from '../../../../platform/commands/common/commands';

/** 파일 목록에서 끌고 있는 것. `[{ id, isFolder }]` */
export const FILES_DRAG_TYPE = 'application/x-dd-files';
export const EXPLORER_VIEW = 'explorer';

/** folder를 비우면 고른 폴더, 고른 것이 없으면 맨 위 */
export const NewDocument = defineCommand<{ folder?: Uri } | void, { uri: Uri }>('files.newDocument');
export const NewOutline = defineCommand<{ folder?: Uri } | void, { uri: Uri }>('files.newOutline');
export const NewFolder = defineCommand<{ folder?: Uri } | void, { uri: Uri }>('files.newFolder');
export const TrashFiles = defineCommand<{ uris: Uri[] }>('files.trash');
/** 비우면 지금 문서 */
export const RevealInExplorer = defineCommand<{ uri: Uri } | void>('files.reveal');
