import type { Uri } from 'contracts';
import { z } from 'zod';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { defineSetting } from '../../../../platform/settings/common/settings';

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
export const DuplicateFile = defineCommand<{ uri: Uri }, { uri: Uri }>('files.duplicate');
/** 옮길 폴더를 고르게 한다 */
export const MoveFiles = defineCommand<{ uris: Uri[] }>('files.moveTo');
export const CopyFilePath = defineCommand<{ uri: Uri } | void>('files.copyPath');
export const ImportAsMarkdown = defineCommand<{ uri: Uri }, { uri: Uri }>('files.importAsMarkdown');

export const SORTS = { name: '이름 차례', nameDown: '이름 거꾸로', modifiedDown: '고친 날짜: 새것부터', modified: '고친 날짜: 옛것부터', createdDown: '만든 날짜: 새것부터', created: '만든 날짜: 옛것부터' } as const;
export type SortOrder = keyof typeof SORTS;
export const SortSetting = defineSetting({ key: 'explorer.sort', title: '파일 목록의 차례', schema: z.enum(Object.keys(SORTS) as [SortOrder, ...SortOrder[]]), initial: 'name' as SortOrder });
/** 문서를 열면 목록에서도 그 자리를 찾아 보인다 */
export const FollowActiveSetting = defineSetting({ key: 'explorer.followActive', title: '연 문서를 목록에서 찾아 보이기', schema: z.boolean(), initial: false as boolean });
