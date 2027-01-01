import type { EditOperation, Hunk, Uri } from 'contracts';
import { quoteAt } from '../../../../../editor/common/anchors';
import { splitText } from '../../../../../editor/common/documentText';
import { applyOperations } from '../../../../../editor/common/editOperations';
import { isOutline } from '../../../../../editor/common/editorRegistry';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { mergePreferring, mergeText } from '../../../../../platform/textMerge/common/textMerge';

export type Suggestion = Pick<Hunk, 'before' | 'after' | 'target'>;

/** 두 글이 다른 곳을 블록 단위로. 넣기만 한 것이면 이웃 블록까지 잡아, 나중에 자리를 다시 찾을 수 있게 한다 */
function suggestionBetween(uri: Uri, before: string, after: string): Suggestion | null {
  if (before === after) return null;
  const limit = Math.min(before.length, after.length);
  let head = 0;
  while (head < limit && before[head] === after[head]) head += 1;
  let tail = 0;
  while (tail < limit - head && before.at(-1 - tail) === after.at(-1 - tail)) tail += 1;
  const blocks = splitText(uri, before);
  const end = before.length - tail;
  const touched = blocks.filter((block) => block.start <= end && head <= block.end);
  const first = touched[0] ?? blocks.findLast((block) => block.end <= head) ?? blocks[0];
  const last = touched.at(-1) ?? first;
  const span = first && last ? { start: Math.min(first.start, head), end: Math.max(last.end, end) } : { start: 0, end: before.length };
  const old = before.slice(span.start, span.end);
  if (old === '') return null;
  return { before: old, after: after.slice(span.start, after.length - (before.length - span.end)), target: { uri, sourceId: null, snapshotId: null, anchor: quoteAt(before, span), label: old.slice(0, 40) } };
}

/** 할 일마다 제안 하나 */
export function toSuggestions(uri: Uri, text: string, operations: readonly EditOperation[]): Suggestion[] {
  if (isOutline(uri)) throw new AppError('invalid', '아웃라인에는 제안을 붙이지 않습니다', { hint: 'as를 edit로 하세요. 사람이 승인하기 전에는 파일에 들어가지 않습니다' });
  return operations.flatMap((operation) => suggestionBetween(uri, text, applyOperations(uri, text, [operation])) ?? []);
}

/** 에이전트가 고친 것(base → after)을 지금 글에 얹는다. 사람이 먼저 고친 곳은 사람 것을 두고 제안으로 돌린다 */
export function mergeEdit(uri: Uri, base: string, now: string, after: string): { text: string; suggestions: Suggestion[]; lost: number } {
  if (now === base) return { text: after, suggestions: [], lost: 0 };
  const merge = mergeText(uri, base, now, after);
  if (merge.text !== null) return { text: merge.text, suggestions: [], lost: 0 };
  if (isOutline(uri)) throw new AppError('conflict', '사람이 같은 줄을 먼저 고쳤습니다', { retryable: true, hint: '문서를 다시 읽고 고치세요' });
  const suggestions: Suggestion[] = [];
  let lost = 0;
  for (const region of merge.regions) {
    if (region.type !== 'conflict') continue;
    const [mine, theirs] = [region.local, region.external].map((lines) => lines.join(merge.eol).trim()) as [string, string];
    const start = mine === '' ? -1 : now.indexOf(mine);
    // 사람이 지운 곳이면 붙일 자리가 없다
    if (start < 0) lost += 1;
    else suggestions.push({ before: mine, after: theirs, target: { uri, sourceId: null, snapshotId: null, anchor: quoteAt(now, { start, end: start + mine.length }), label: mine.slice(0, 40) } });
  }
  return { text: mergePreferring(uri, base, now, after, 'local'), suggestions, lost };
}
