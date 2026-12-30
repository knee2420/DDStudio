import type { EditOperation, Target, Uri } from 'contracts';
import { AppError } from '../../platform/ipc/common/appError';
import { locate, plainOfMarkdown, type TextSpan } from './anchors';
import { readBlocks, readTextTree } from './documentText';
import { isOutline } from './editorRegistry';

// 에이전트가 고치기 전에 보는 것. 화면에 닿기 전에 본체에서 막는다

interface Touch {
  nodeId: string;
  /** 블록 안의 어디. null이면 블록 전체 */
  range: TextSpan | null;
}
const textOf = (block: { text: string } | undefined) => block?.text ?? '';
function nthIndex(text: string, wanted: string, nth: number): number {
  let at = -1;
  for (let count = 0; count < nth; count += 1) if ((at = text.indexOf(wanted, at + 1)) < 0) return -1;
  return at;
}

/** 할 일 하나가 바꾸거나 없애는 자리. 덧붙이기만 하면 비어 있다 */
function touchesOf(blocks: readonly { nodeId: string; text: string }[], operation: EditOperation): Touch[] {
  const between = (from: string, to: string): Touch[] => {
    const [start, end] = [from, to].map((id) => blocks.findIndex((block) => block.nodeId === id)) as [number, number];
    return blocks.slice(start, end + 1).map(({ nodeId }) => ({ nodeId, range: null }));
  };
  switch (operation.op) {
    case 'replaceText': {
      const at = nthIndex(textOf(blocks.find((block) => block.nodeId === operation.nodeId)), operation.find, operation.nth);
      return [{ nodeId: operation.nodeId, range: at < 0 ? null : { start: at, end: at + operation.find.length } }];
    }
    case 'replace':
    case 'delete':
    case 'move':
      return between(operation.from, operation.to);
    case 'editTable':
    case 'setDone':
      return [{ nodeId: operation.nodeId, range: null }];
    case 'setProperty': {
      const properties = blocks.find((block) => 'type' in block && block.type === 'properties');
      return properties ? [{ nodeId: properties.nodeId, range: null }] : [];
    }
    case 'insert':
    case 'addFootnote':
      return [];
  }
}

/** 자리를 이 글의 블록과 범위로. 글이 바뀌어 못 찾으면 비어 있다 */
export function touchesAt(uri: Uri, text: string, { anchor }: Pick<Target, 'anchor'>): Touch[] {
  if (!anchor) return readBlocks(uri, text).map(({ nodeId }) => ({ nodeId, range: null }));
  if (isOutline(uri)) {
    const blocks = readBlocks(uri, text);
    if (anchor.kind === 'node') return blocks.some((block) => block.nodeId === anchor.nodeId) ? [{ nodeId: anchor.nodeId, range: anchor.range }] : [];
    if (anchor.kind !== 'quote') return [];
    const block = blocks.find((each) => each.text.includes(anchor.exact));
    return block ? [{ nodeId: block.nodeId, range: { start: block.text.indexOf(anchor.exact), end: block.text.indexOf(anchor.exact) + anchor.exact.length } }] : [];
  }
  const span = locate(uri, text, anchor);
  return span ? readTextTree(uri, text).flatMap((block) => (block.start < span.end && span.start < block.end ? [{ nodeId: block.nodeId, range: span.start <= block.start && block.end <= span.end ? null : { start: Math.max(0, span.start - block.start), end: Math.min(block.end, span.end) - block.start } }] : [])) : [];
}
const overlaps = (a: Touch, b: Touch) => a.nodeId === b.nodeId && (!a.range || !b.range || (a.range.start < b.range.end && b.range.start < a.range.end));

/** 사람이 뺀 자리를 건드리면 막는다 */
export function requireNotExcluded(uri: Uri, text: string, operations: readonly EditOperation[], excluded: readonly Target[]): void {
  if (excluded.length === 0) return;
  const kept = excluded.flatMap((target) => touchesAt(uri, text, target));
  const blocks = readBlocks(uri, text);
  const index = operations.findIndex((operation) => touchesOf(blocks, operation).some((touch) => kept.some((each) => overlaps(touch, each))));
  if (index >= 0) throw new AppError('denied', '사람이 뺀 자리입니다', { index, hint: '그 할 일을 빼고 다시 보내세요' });
}

/**
 * 고칠 곳으로 고른 블록 밖은 그대로여야 한다.
 * 고치는 사이 번호가 바뀌므로, 맡길 때의 글(original)에서 고르지 않은 블록이 하나도 줄지 않았는지 센다
 */
export function requireOnlyInside(uri: Uri, original: string, before: string, after: string, targets: readonly Target[]): void {
  const chosen = new Set(targets.flatMap((target) => touchesAt(uri, original, target).map(({ nodeId }) => nodeId)));
  const keyed = isOutline(uri);
  const count = (text: string) => {
    const counts = new Map<string, number>();
    for (const block of readBlocks(uri, text)) {
      const key = keyed ? `${block.nodeId}\n${block.text}` : block.text;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  };
  const inside = (parentId: string | null, blocks: ReadonlyMap<string, string | null>): boolean => parentId !== null && (chosen.has(parentId) || inside(blocks.get(parentId) ?? null, blocks));
  const blocks = readBlocks(uri, original);
  const parents = new Map(blocks.map((block) => [block.nodeId, block.parentId]));
  const [now, next] = [count(before), count(after)];
  for (const block of blocks) {
    if (chosen.has(block.nodeId) || inside(block.parentId, parents)) continue;
    const key = keyed ? `${block.nodeId}\n${block.text}` : block.text;
    if ((next.get(key) ?? 0) < (now.get(key) ?? 0)) throw new AppError('denied', `고칠 곳으로 고르지 않은 자리입니다: ${block.text.slice(0, 40)}`, { hint: '고른 블록 안에서만 고치세요' });
  }
}

/** 「모양만」이면 읽히는 글은 한 글자도 달라지지 않아야 한다 */
export function requireSameWords(uri: Uri, before: string, after: string): void {
  const words = (text: string) =>
    isOutline(uri)
      ? readBlocks(uri, text).map((block) => plainOfMarkdown(block.text).text).filter(Boolean).sort().join('\n')
      : plainOfMarkdown(text.replaceAll(/^\s*:{3,}.*$/gm, '').replaceAll(/\\([^\w\s])/g, '$1')).text;
  if (words(before) !== words(after)) throw new AppError('invalid', '모양만 바꾸기로 했는데 글이 달라집니다', { hint: '글도 고치려면 mode를 text로 하세요' });
}
