import { FileChange, FileEntry, SourceId, Uri, Version } from 'contracts';
import { z } from 'zod';
import { extensionOf } from '../../../base/common/path';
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
/** folder는 첨부 폴더 표기(`/`, `./`, `./files`, `files`). 비우면 문서와 같은 폴더 */
export const SaveAttachment = defineRequest('workbench.files.saveAttachment', { document: Uri, name: z.string().min(1), bytes: Bytes, folder: z.string().nullable().default(null) }, { uri: Uri });
/** 이 폴더 바로 아래의 날짜. 이름만 볼 때보다 느려 따로 묻는다 */
export const ListFileTimes = defineRequest('workbench.files.times', { uri: Uri }, { times: z.array(z.object({ uri: Uri, modifiedAt: z.number(), createdAt: z.number() })) });
export const CopyFile = defineRequest('workbench.files.copy', { from: Uri, to: Uri });
/** 컴퓨터에서 끌어 온 파일. 같은 이름이 있으면 번호를 붙인다 */
export const ImportFile = defineRequest('workbench.files.import', { folder: Uri, name: z.string().min(1), bytes: Bytes }, { uri: Uri });
export const CreateFolder = defineRequest('workbench.files.createFolder', { uri: Uri });
/** 이름 바꾸기와 옮기기. 하나라도 옮기지 못하면 모두 제자리에 둔다 */
export const MoveFiles = defineRequest('workbench.files.move', { moves: z.array(z.object({ from: Uri, to: Uri })).min(1) });
/** 휴지통으로 보낸다. 영영 지우지 않는다 */
export const TrashFile = defineRequest('workbench.files.trash', { uris: z.array(Uri).min(1) });
const TEXT = new Set(['md', 'markdown', 'txt', 'json', 'jsonl', 'outline', 'csv', 'tsv', 'yaml', 'yml', 'toml', 'html', 'css', 'xml', 'svg', 'js', 'ts', 'tsx', 'jsx', 'py']);
/** 글이 든 파일 */
export const isTextFile = (uri: Uri): boolean => TEXT.has(extensionOf(uri));

export const FilesChanged = defineNotice('workbench.files.changed', { changes: z.array(FileChange) });

/** 화면에서 작업 폴더의 그림과 소리를 여는 주소. 본체가 이 주소만 답한다 */
export const WORKSPACE_SCHEME = 'ddfile';
export const workspaceFileUrl = (uri: Uri): string => `${WORKSPACE_SCHEME}://workspace/${uri.split('/').map(encodeURIComponent).join('/')}`;
