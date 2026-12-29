import { toDisposable, type IDisposable } from '../common/lifecycle';

/** 끌어 온 것을 스스로 받는 상자에 단다. 화면을 나누는 틀이 그 위를 덮지 않는다 */
export const OWN_DROP = 'data-own-drop';

const claims = new Map<Element, (event: DragEvent) => boolean>();

/** 자리에 따라 받기도 하고 안 받기도 하는 상자 */
export function claimDrop(element: Element, takes: (event: DragEvent) => boolean): IDisposable {
  claims.set(element, takes);
  return toDisposable(() => claims.delete(element));
}

/** 이 자리의 내용이 끌어 온 것을 스스로 받는지. 화면을 나누는 틀은 내용보다 먼저 들으므로 덮기 전에 묻는다 */
export function isDropClaimed(event: DragEvent): boolean {
  if (!(event.target instanceof Element)) return false;
  if (event.target.closest(`[${OWN_DROP}]`)) return true;
  for (let element: Element | null = event.target; element; element = element.parentElement) if (claims.get(element)?.(event)) return true;
  return false;
}
