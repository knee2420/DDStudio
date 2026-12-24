import type { Call, Item } from './types';

export const ROW = { arrow: 60, self: 68, comment: 40, group: 36, groupEnd: 18, emptyGroup: 24, call: 48, callLine: 20 };

/** 부르기는 여기서만 다른 것을 한 줄씩 보인다 */
export const callHeight = (call: Call): number => ROW.call + ROW.callLine * call.lines.filter((line) => line.field === 'only').length;

export interface Row {
  item: Item;
  y: number;
  height: number;
  depth: number;
  /** 펼친 원문의 줄이면, 이 그림에 있는 부르기의 id. 보기만 한다 */
  inside?: string;
  /** 묶음이나 펼친 부르기면 제목부터 끝까지 */
  boxHeight?: number;
}

/** 줄을 끼울 수 있는 자리. afterId가 null이면 parentId의 맨 앞 */
export interface Gap {
  y: number;
  parentId: string;
  afterId: string | null;
  depth: number;
}

export interface Layout {
  rows: Row[];
  gaps: Gap[];
  height: number;
}

/** open을 주면 그 자리에 화살표 한 줄만큼을 비워 둔다. insides는 펼친 부르기마다의 원문 */
export function layoutItems(items: Item[], stepsId: string, top = 0, open?: Pick<Gap, 'parentId' | 'afterId'>, insides?: ReadonlyMap<string, { items: Item[] | null }>): Layout {
  const rows: Row[] = [];
  const gaps: Gap[] = [];
  let y = top;
  const addGap = (parentId: string, afterId: string | null, depth: number) => {
    gaps.push({ y, parentId, afterId, depth });
    if (open?.parentId === parentId && open.afterId === afterId) y += ROW.arrow;
  };
  const walk = (list: Item[], parentId: string, depth: number, inside?: string) => {
    if (!inside) addGap(parentId, null, depth);
    for (const item of list) {
      const start = y;
      if (item.kind === 'group') {
        const row: Row = { item, y, height: ROW.group, depth, inside };
        rows.push(row);
        y += ROW.group;
        if (!item.off) {
          walk(item.items, item.id, depth + 1, inside);
          y += item.items.length === 0 ? ROW.emptyGroup : ROW.groupEnd;
        }
        row.boxHeight = y - start;
      } else if (item.kind === 'call') {
        const row: Row = { item, y, height: callHeight(item), depth, inside };
        rows.push(row);
        y += row.height;
        const opened = insides?.get(item.id)?.items;
        if (opened) {
          walk(opened, item.id, depth + 1, inside ?? item.id);
          y += ROW.groupEnd;
          row.boxHeight = y - start;
        }
      } else {
        const height = item.kind === 'comment' ? ROW.comment : item.from === item.to ? ROW.self : ROW.arrow;
        rows.push({ item, y, height, depth, inside });
        y += height;
      }
      if (!inside) addGap(parentId, item.id, depth);
    }
  };
  walk(items, stepsId, 0);
  return { rows, gaps, height: y };
}

export function nearestGap(gaps: Gap[], y: number): Gap | undefined {
  return gaps.reduce<Gap | undefined>((best, gap) => (!best || Math.abs(gap.y - y) < Math.abs(best.y - y) ? gap : best), undefined);
}

/** 줄을 들어 옮기는 동안 나머지가 비켜 설 거리 */
export interface Settling {
  /** 놓일 자리 */
  slot: { y: number; height: number };
  /** 이 높이에서 시작하는 줄이 움직일 거리. 끝나는 쪽이면 isEnd */
  offset: (y: number, isEnd?: boolean) => number;
}

export function settle(rows: Row[], ids: string[], gap: Gap): Settling {
  const lifted = rows.filter((row) => !row.inside && ids.includes(row.item.id)).map((row) => ({ y: row.y, height: row.boxHeight ?? row.height }));
  const height = lifted.reduce((sum, one) => sum + one.height, 0);
  const above = (y: number) => lifted.reduce((sum, one) => sum + (one.y < y ? one.height : 0), 0);
  return {
    slot: { y: gap.y - above(gap.y), height },
    offset: (y, isEnd = false) => (gap.y < y || (!isEnd && gap.y === y) ? height : 0) - above(y),
  };
}
