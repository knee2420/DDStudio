import { Uri, type ImageId } from 'contracts';
import { z } from 'zod';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { defineNotice, defineRequest } from '../../../../platform/ipc/common/ipc';

/** 승인을 기다리는 글에 든 그림. 앱의 보관 폴더에 있고, 승인해야 작업 폴더에 생긴다 */
export const ListStagedImages = defineRequest('workbench.stagedImages.list', {}, { uris: z.array(Uri) });
export const StagedImagesChanged = defineNotice('workbench.stagedImages.changed', { uris: z.array(Uri) });
/** 파일에 쓸 글에 든 그림을 작업 폴더에 넣는다. 하나라도 못 넣으면 실패한다 */
export const KeepStagedImages = defineRequest('workbench.stagedImages.keep', { text: z.string() });

export const IStagedImagesHostService = createServiceIdentifier<IStagedImagesHostService>('stagedImagesHostService');
export interface IStagedImagesHostService {
  /** 승인하면 이 자리에 생긴다. 같은 폴더에 같은 그림을 이미 맡겼으면 그 자리를 돌려준다 */
  stage(image: { imageId: ImageId; document: Uri | null; name: string; bytes: Uint8Array; folder: string | null }): Promise<Uri>;
  commitUri(uri: Uri): Promise<void>;
  discardUri(uri: Uri): Promise<void>;
}
