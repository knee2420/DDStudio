import { createVersionControl, resolveMerge, type FileReview, type MergeResult } from 'version-control';

/** 견주고 합치는 계산만 쓴다. 저장하는 일은 하지 않는다 */
const engine = createVersionControl();

/** 같은 글(base)에서 따로 고친 두 글을 합친다. 겹치면 `text`가 null */
export const mergeText = (path: string, base: string, local: string, external: string): MergeResult => engine.merge(path, base, local, external);

/** 합치되, 겹친 곳은 한쪽을 따른다 */
export function mergePreferring(path: string, base: string, local: string, external: string, prefer: 'local' | 'external'): string {
  if (local === external || external === base) return local;
  if (local === base) return external;
  const merge = mergeText(path, base, local, external);
  const text = merge.text ?? resolveMerge(merge, new Map(merge.regions.flatMap((region) => (region.type === 'conflict' ? [[region.id, prefer] as const] : []))));
  return text !== null && merge.isValid(text) ? text : prefer === 'local' ? local : external;
}

/** 두 글에서 바뀐 곳. 같으면 null */
export function compareText(path: string, before: string, after: string): FileReview | null {
  if (before === after) return null;
  return engine.review([{ path, content: before }], [{ path, content: after }]).getState().files[0] ?? null;
}
