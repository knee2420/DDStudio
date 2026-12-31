import { ErrorShape, ImageId, Uri } from 'contracts';
import { z } from 'zod';
import type { IObservable } from '../../../../base/common/observable';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { defineNotice, defineRequest } from '../../../../platform/ipc/common/ipc';

const base = { id: z.string(), /** 대표하는 자리 */ uri: Uri, createdAt: z.number() };
/** 승인해야 작업 폴더에 반영되는 것. 이미 반영한 것은 여기 넣지 않는다 */
export const PendingFileItem = z.discriminatedUnion('kind', [
  z.object({ ...base, kind: z.literal('saveImage'), imageId: ImageId }),
  z.object({ ...base, kind: z.literal('writeFile'), stagingPath: z.string() }),
  z.object({ ...base, kind: z.literal('writeBundle'), stagingDir: z.string(), /** 맡아 둔 순서가 곧 파일 이름이다 */ files: z.array(Uri).min(1) }),
  z.object({ ...base, kind: z.literal('trash'), targets: z.array(z.object({ uri: Uri, /** 맡길 때의 모습. 그 뒤 바뀌었으면 버리지 않는다 */ stamp: z.string() })).min(1) }),
]);
export type PendingFileItem = z.output<typeof PendingFileItem>;

/** 승인하면 바뀌는 파일 모두 */
export const urisOf = (item: PendingFileItem): readonly Uri[] => (item.kind === 'trash' ? item.targets.map(({ uri }) => uri) : item.kind === 'writeBundle' ? item.files : [item.uri]);

/** 못 한 것은 목록에 남고, 까닭을 돌려준다 */
const Decided = { left: z.number(), failed: z.array(ErrorShape) };
export const ListPendingFiles = defineRequest('workbench.pendingFiles.list', {}, { items: z.array(PendingFileItem) });
export const ApprovePendingFile = defineRequest('workbench.pendingFiles.approve', { id: z.string().nullable() }, Decided);
export const RejectPendingFile = defineRequest('workbench.pendingFiles.reject', { id: z.string().nullable() }, Decided);
export const PendingFilesChanged = defineNotice('workbench.pendingFiles.changed', { items: z.array(PendingFileItem) });

export const IPendingFilesHostService = createServiceIdentifier<IPendingFilesHostService>('pendingFilesHostService');
export interface IPendingFilesHostService {
  stageImage(uri: Uri, imageId: ImageId): Promise<void>;
  stageTrash(uris: readonly Uri[]): Promise<void>;
  stageFile(input: { folder: Uri; name: string; bytes: Uint8Array }): Promise<Uri>;
  /** title이 있으면 그 이름의 새 폴더에 담는다 */
  stageBundle(input: { folder: Uri; title: string; files: readonly { path: string; bytes: Uint8Array }[] }): Promise<{ folder: Uri; uris: Uri[] }>;
}

export const IPendingFilesService = createServiceIdentifier<IPendingFilesService>('pendingFilesService');
export interface IPendingFilesService {
  readonly items: IObservable<readonly PendingFileItem[]>;
  /** id가 null이면 모두. 못 한 것은 까닭을 알린다 */
  approve(id: string | null): Promise<void>;
  reject(id: string | null): Promise<void>;
}
