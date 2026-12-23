/**
 * 뒤의 순서에 앞에만 있던 것을 원래 이웃 옆으로 끼워 넣는다.
 * before는 앞의 전체 순서, extra는 그중 끼워 넣을 것.
 */
export function insertByNeighbor<T>(after: readonly T[], before: readonly T[], extra: ReadonlySet<T>): T[] {
  const result = [...after];
  before.forEach((item, index) => {
    if (!extra.has(item) || result.includes(item)) return;
    let at = 0;
    for (let i = index - 1; i >= 0; i -= 1) {
      const found = result.indexOf(before[i]!);
      if (found >= 0) {
        at = found + 1;
        break;
      }
    }
    result.splice(at, 0, item);
  });
  return result;
}

/** 순서를 바꾸지 않은 것을 가장 많이 남긴다. 여기에 없는 것만 옮겨진 것이다 */
export function keptInOrder(positions: readonly number[]): Set<number> {
  const tails: number[] = [];
  const previous: number[] = [];
  positions.forEach((position, i) => {
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (positions[tails[middle]!]! < position) low = middle + 1;
      else high = middle;
    }
    previous[i] = low > 0 ? tails[low - 1]! : -1;
    tails[low] = i;
  });
  const kept = new Set<number>();
  for (let i = tails.at(-1) ?? -1; i >= 0; i = previous[i]!) kept.add(positions[i]!);
  return kept;
}
