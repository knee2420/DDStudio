import { flatten, formatArrow } from './read';
import type { Gap } from './layout';
import type { Item, NewNode, Sequence, SequenceRequest } from './types';

export const insertAt = (gap: Pick<Gap, 'parentId' | 'afterId'>, items: NewNode[]): SequenceRequest =>
  gap.afterId === null
    ? { op: 'insert_after', targetId: gap.parentId, items, inside: true }
    : { op: 'insert_after', targetId: gap.afterId, items };

export const moveTo = (gap: Pick<Gap, 'parentId' | 'afterId'>, ids: string[]): SequenceRequest =>
  gap.afterId === null ? { op: 'move', ids, under: gap.parentId } : { op: 'move', ids, under: gap.afterId, inside: false };

/** 옮겨도 뜻이 있는 자리만 남긴다. 자기 안과, 하나만 옮길 때 지금 자리의 앞뒤는 뺀다 */
export function gapsFor(gaps: Gap[], items: Item[], ids: string[]): Gap[] {
  const own = new Set(flatten(flatten(items).filter((item) => ids.includes(item.id))).map((item) => item.id));
  return gaps.filter((gap, index) => {
    if (own.has(gap.parentId) || (gap.afterId !== null && ids.includes(gap.afterId))) return false;
    if (ids.length > 1) return true;
    // 바로 뒤에 이 줄이 오는 자리는 지금 자리다
    const next = gaps.slice(index + 1).find((other) => other.parentId === gap.parentId);
    return next?.afterId !== ids[0];
  });
}

/** 고른 것 가운데 다른 고른 묶음 안에 든 것을 빼고, 그림의 순서대로 늘어놓는다 */
export function topmost(items: Item[], ids: string[]): string[] {
  return items.flatMap((item) => (ids.includes(item.id) ? [item.id] : item.kind === 'group' ? topmost(item.items, ids) : []));
}

/** 화살표의 방향을 뒤집는다. 화살표가 아닌 것과 자기에게 돌아오는 것은 그대로 둔다 */
export const reverse = (items: Item[], ids: string[]): SequenceRequest[] =>
  flatten(items).flatMap((item): SequenceRequest[] =>
    item.kind === 'arrow' && item.from !== item.to && ids.includes(item.id)
      ? [{ op: 'replace', id: item.id, text: formatArrow({ ...item, from: item.to, to: item.from }) }]
      : [],
  );

/** 세로줄 이름을 바꾸면 그 이름을 쓰는 화살표도 함께 바꾼다 */
export function renameLane(sequence: Sequence, from: string, to: string): SequenceRequest[] {
  const lane = sequence.lanes.find(({ name }) => name === from);
  const own: SequenceRequest = lane?.id
    ? { op: 'replace', id: lane.id, text: to }
    : appendLane(sequence, to);
  const swap = (name: string) => (name === from ? to : name);
  const arrows = flatten(sequence.items).flatMap((item): SequenceRequest[] =>
    item.kind === 'arrow' && (item.from === from || item.to === from)
      ? [{ op: 'replace', id: item.id, text: formatArrow({ ...item, from: swap(item.from), to: swap(item.to) }) }]
      : [],
  );
  return [own, ...arrows];
}

export function appendLane(sequence: Sequence, name: string): SequenceRequest {
  const last = sequence.lanes.findLast((lane) => lane.id !== null)?.id ?? null;
  return insertAt({ parentId: sequence.lanesId, afterId: last }, [{ text: name }]);
}

export const isLaneUsed = (sequence: Sequence, name: string): boolean =>
  flatten(sequence.items).some((item) => item.kind === 'arrow' && (item.from === name || item.to === name));
