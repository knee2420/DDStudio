export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
const GAP = 12;

/** 카드를 짚은 것 아래에, 좁으면 위, 오른쪽, 왼쪽 차례로 둔다. 화면 밖으로는 나가지 않는다 */
export function placeCard(target: Box | null, card: { width: number; height: number }, view: { width: number; height: number }): { left: number; top: number } {
  const inside = (left: number, top: number) => ({ left: Math.round(Math.max(GAP, Math.min(left, view.width - card.width - GAP))), top: Math.round(Math.max(GAP, Math.min(top, view.height - card.height - GAP))) });
  if (!target) return inside((view.width - card.width) / 2, (view.height - card.height) / 2);
  const bottom = target.top + target.height + GAP;
  const right = target.left + target.width + GAP;
  if (bottom + card.height + GAP <= view.height) return inside(target.left, bottom);
  if (target.top - card.height - GAP >= GAP) return inside(target.left, target.top - card.height - GAP);
  if (right + card.width + GAP <= view.width) return inside(right, target.top);
  if (target.left - card.width - GAP >= GAP) return inside(target.left - card.width - GAP, target.top);
  // 화면을 거의 다 차지하는 것은 안쪽 아래에 겹친다
  return inside(target.left + GAP, view.height - card.height - GAP * 2);
}
