import { Uri } from 'contracts';
import { z } from 'zod';
import type { Event } from '../../../../base/common/event';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { defineNotice, defineRequest } from '../../../../platform/ipc/common/ipc';

/** 사람이 남긴 문서 하나의 어느 때 모습. 저절로 남는 것은 없다. 작업 폴더 전체의 커밋과는 따로 남는다 */
export const DocumentVersionInfo = z.object({
  id: z.string(),
  label: z.string(),
  createdAt: z.number(),
});
export type DocumentVersionInfo = z.infer<typeof DocumentVersionInfo>;

/** 오래된 순서 */
export const ListDocumentVersions = defineRequest('workbench.documentVersions.list', { uri: Uri }, { versions: z.array(DocumentVersionInfo) });
export const SaveDocumentVersion = defineRequest(
  'workbench.documentVersions.save',
  { uri: Uri, content: z.string(), /** 비우면 차례대로 이름을 붙인다 */ label: z.string().min(1).nullable().default(null) },
  { version: DocumentVersionInfo, /** 새로 남겼는지, 같은 글에 이름만 붙였는지, 마지막과 같아 그대로 두었는지 */ outcome: z.enum(['created', 'named', 'same']) },
);
export const ReadDocumentVersion = defineRequest('workbench.documentVersions.read', { uri: Uri, id: z.string() }, { content: z.string() });
export const RenameDocumentVersion = defineRequest('workbench.documentVersions.rename', { uri: Uri, id: z.string(), label: z.string().min(1) }, { version: DocumentVersionInfo });
export const MoveDocumentVersions = defineRequest('workbench.documentVersions.move', { from: Uri, to: Uri }, {});
/** uri가 null이면 어느 것이든 바뀌었을 수 있다 */
export const DocumentVersionsChanged = defineNotice('workbench.documentVersions.changed', { uri: Uri.nullable() });

export type SavedVersion = { version: DocumentVersionInfo; outcome: 'created' | 'named' | 'same' };

/** 본체의 다른 기능이 문서의 버전을 남기는 곳 */
export const IDocumentVersionsHostService = createServiceIdentifier<IDocumentVersionsHostService>('documentVersionsHostService');
export interface IDocumentVersionsHostService {
  readonly onDidChange: Event<Uri | null>;
  list(uri: Uri): Promise<DocumentVersionInfo[]>;
  save(uri: Uri, content: string, label: string | null): Promise<SavedVersion>;
  read(uri: Uri, id: string): Promise<string>;
  rename(uri: Uri, id: string, label: string): Promise<DocumentVersionInfo>;
  /** 문서나 폴더를 옮긴 뒤에 부른다 */
  move(from: Uri, to: Uri): Promise<void>;
}

// ── 화면
export const HISTORY_VIEW = 'history';

/** uri를 비우면 지금 문서의 버전을 남긴다 */
export const SaveDocument = defineCommand<{ label?: string; uri?: Uri } | void, { version: DocumentVersionInfo | null }>('documentVersions.save');
export const ShowHistory = defineCommand('documentVersions.show');
/** to가 없으면 지금 글과 */
export const CompareDocumentVersion = defineCommand<{ uri: Uri; from: string; to?: string | null }>('documentVersions.compare');
export const RestoreDocumentVersion = defineCommand<{ uri: Uri; id: string }>('documentVersions.restore');

export const IDocumentVersionsService = createServiceIdentifier<IDocumentVersionsService>('documentVersionsService');
export interface IDocumentVersionsService {
  readonly onDidChange: Event<Uri | null>;
  list(uri: Uri): Promise<readonly DocumentVersionInfo[]>;
  /** 쓰던 글을 파일에 저장하고 버전으로 남긴다 */
  save(uri: Uri, label?: string): Promise<SavedVersion>;
  read(uri: Uri, id: string): Promise<string>;
  rename(uri: Uri, id: string, label: string): Promise<void>;
  /** 열린 문서와 어긋나지 않게 글을 바꾸고 저장한다. 지금 글이 expected가 아니면 바꾸지 않는다 */
  replace(uri: Uri, expected: string, next: string): Promise<void>;
  /** 이 버전으로 되돌린다. 이미 같은 글이면 false */
  restore(uri: Uri, id: string): Promise<boolean>;
}
