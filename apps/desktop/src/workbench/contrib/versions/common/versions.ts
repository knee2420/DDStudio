import { Uri } from 'contracts';
import { z } from 'zod';
import { baseName, withoutExtension } from '../../../../base/common/path';
import type { IObservable } from '../../../../base/common/observable';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { Bytes, defineNotice, defineRequest } from '../../../../platform/ipc/common/ipc';

/** 앞의 커밋에서 달라진 파일 */
export const VersionChange = z.object({
  kind: z.enum(['added', 'modified', 'deleted', 'renamed', 'moved']),
  uri: Uri,
  oldUri: Uri.nullable().default(null),
  contentChanged: z.boolean(),
});
export type VersionChange = z.infer<typeof VersionChange>;

/** 커밋 하나. 사람이 남긴 작업 폴더 전체의 그때 모습이다 */
export const VersionInfo = z.object({
  id: z.string(),
  label: z.string(),
  createdAt: z.number(),
  files: z.number(),
  /** 견줄 앞의 커밋. 첫 커밋이면 null */
  parentId: z.string().nullable(),
  /** 앞의 커밋에서 바뀐 파일의 수 */
  changeCount: z.number(),
  /** 그 가운데 앞의 것. 많으면 다 담지 않는다 */
  changes: z.array(VersionChange),
});
export type VersionInfo = z.infer<typeof VersionInfo>;

/** 이름을 적지 않았을 때. 무엇을 고쳤는지로 짓는다 */
export function defaultLabel(changes: readonly VersionChange[]): string {
  const [first] = changes;
  if (!first) return '지금 모습';
  const name = withoutExtension(baseName(first.uri));
  return changes.length === 1 ? `${name} ${{ added: '더함', modified: '고침', deleted: '지움', renamed: '이름 바꿈', moved: '옮김' }[first.kind]}` : `${name} 외 ${changes.length - 1}개 고침`;
}

const VersionedFile = z.object({ path: Uri, content: z.union([z.string(), Bytes]) });
export type VersionedFile = z.infer<typeof VersionedFile>;
const ChangeStatus = z.object({ changes: z.array(VersionChange), baseline: z.string().nullable(), ready: z.boolean() });
export type ChangeStatus = z.infer<typeof ChangeStatus>;

/** 지금 모습을 커밋한다. 마지막 커밋과 같으면 새로 만들지 않는다 */
export const CommitVersion = defineRequest('workbench.versions.commit', { /** 비우면 고친 문서의 이름으로 짓는다 */ label: z.string().min(1).nullable().default(null) }, { version: VersionInfo, created: z.boolean() });
/** 사람이 남긴 커밋. 오래된 순서 */
export const ListVersions = defineRequest('workbench.versions.list', {}, { versions: z.array(VersionInfo) });
/** 두 모습에서 서로 다른 파일만. to가 없으면 지금, uris가 없으면 모든 파일 */
export const CompareVersions = defineRequest(
  'workbench.versions.compare',
  { from: z.string(), to: z.string().nullable().default(null), uris: z.array(Uri).nullable().default(null) },
  { before: z.array(VersionedFile), after: z.array(VersionedFile) },
);
/** 지금 모습은 남기지 않으므로 화면에서 먼저 묻는다. uris가 없으면 폴더 전체 */
export const RestoreVersion = defineRequest('workbench.versions.restore', { id: z.string(), uris: z.array(Uri).nullable().default(null) }, { changed: z.array(Uri) });
export const GetVersionStatus = defineRequest('workbench.versions.status', {}, ChangeStatus.shape);
export const VersionsChanged = defineNotice('workbench.versions.changed', { status: ChangeStatus, /** 커밋의 목록도 바뀌었는지 */ list: z.boolean() });

// ── 화면
export const VERSIONS_VIEW = 'versions';
/** 되돌리기 전에 묻는 말 */
export const LOST = '커밋하거나 버전으로 남기지 않은 글은 사라집니다.';
export const COMPARE_PANEL = 'versionCompare';

/** 이름을 비우면 고친 문서의 이름으로 짓는다 */
export const CommitChanges = defineCommand<{ label?: string } | void, { version: VersionInfo | null }>('versions.commit');
export const ShowVersions = defineCommand('versions.show');
/** to가 없으면 지금과. 옮긴 파일이면 옛 자리도 준다 */
export const CompareVersion = defineCommand<{ from: string; to?: string | null; uri?: Uri | null; oldUri?: Uri | null }>('versions.compare');
export const RestoreVersionCommand = defineCommand<{ id: string; uris?: Uri[] | null }>('versions.restore');

export const IVersionsService = createServiceIdentifier<IVersionsService>('versionsService');
export interface IVersionsService {
  readonly versions: IObservable<readonly VersionInfo[]>;
  readonly status: IObservable<ChangeStatus>;
  /** 쓰던 글을 모두 저장하고 커밋한다. 바뀐 것이 없으면 null */
  commit(label?: string): Promise<VersionInfo | null>;
  compare(from: string, to: string | null, uris: readonly Uri[] | null): Promise<{ before: VersionedFile[]; after: VersionedFile[] }>;
  restore(id: string, uris: readonly Uri[] | null): Promise<{ changed: Uri[] }>;
}
