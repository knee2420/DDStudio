import { Uri } from 'contracts';
import { z } from 'zod';
import { Bytes, defineRequest } from '../../platform/ipc/common/ipc';

/** 문서 첫 쪽의 그림(PNG). 쪽으로 나뉜 문서만 있다 */
export const ReadCover = defineRequest('workbench.source.cover', { uri: Uri, width: z.int().positive().max(2000) }, { bytes: Bytes });
