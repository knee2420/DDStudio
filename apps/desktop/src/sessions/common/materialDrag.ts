import type { CommentMaterial } from 'contracts';
import { z } from 'zod';
import { baseName, parentOf } from '../../base/common/path';

const Dragged = z.array(z.object({ id: z.string(), isFolder: z.boolean() }));
/** 파일 목록에서 끌어 온 것. 폴더는 뺀다 */
export function materialsOfDrag(json: string): CommentMaterial[] {
  try {
    return Dragged.parse(JSON.parse(json)).filter((item) => !item.isFolder).map(({ id }) => ({ title: baseName(id), quote: '', detail: parentOf(id), uri: id, sourceId: null, url: null, anchor: null }));
  } catch {
    return [];
  }
}
