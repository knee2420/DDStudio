import { FileChange, FileEntry, SourceId, Uri, Version } from 'contracts';
import { z } from 'zod';
import { Bytes, defineNotice, defineRequest } from '../../ipc/common/ipc';

export const ListFiles = defineRequest('workbench.files.list', { uri: Uri, recursive: z.boolean().default(false) }, { entries: z.array(FileEntry) });
/** 목록에 보일 항목 하나. 없으면 null */
export const FindFile = defineRequest('workbench.files.find', { uri: Uri }, { entry: FileEntry.nullable() });
export const ReadFile = defineRequest('workbench.files.read', { uri: Uri }, { content: z.string(), version: Version });
export const ReadFileBytes = defineRequest(
  'workbench.files.readBytes',
  { uri: Uri.nullable().default(null), sourceId: SourceId.nullable().default(null) },
  { bytes: Bytes, version: Version },
);
/** version이 없으면 새 파일이라는 뜻이다. 이미 있으면 `conflict` */
export const WriteFile = defineRequest('workbench.files.write', { uri: Uri, content: z.string(), version: Version.nullable().default(null) }, { version: Version });
export const SaveAttachment = defineRequest('workbench.files.saveAttachment', { document: Uri, name: z.string().min(1), bytes: Bytes }, { uri: Uri });
export const CreateFolder = defineRequest('workbench.files.createFolder', { uri: Uri });
/** 이름 바꾸기와 옮기기 */
export const MoveFile = defineRequest('workbench.files.move', { from: Uri, to: Uri });
/** 휴지통으로 보낸다. 영영 지우지 않는다 */
export const TrashFile = defineRequest('workbench.files.trash', { uris: z.array(Uri).min(1) });
export const SearchFiles = defineRequest(
  'workbench.files.search',
  { text: z.string(), matchCase: z.boolean().default(false), limit: z.int().positive().max(2000).default(500) },
  {
    groups: z.array(z.object({ uri: Uri, matches: z.array(z.object({ line: z.int(), text: z.string(), ranges: z.array(z.tuple([z.int(), z.int()])) })) })),
    truncated: z.boolean(),
  },
);
export const FilesChanged = defineNotice('workbench.files.changed', { changes: z.array(FileChange) });

/** 화면에서 작업 폴더의 그림과 소리를 여는 주소. 본체가 이 주소만 답한다 */
export const WORKSPACE_SCHEME = 'ddfile';
export const workspaceFileUrl = (uri: Uri): string => `${WORKSPACE_SCHEME}://workspace/${uri.split('/').map(encodeURIComponent).join('/')}`;
