import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from 'react';

const selector = (change: string) => `[data-change="${CSS.escape(change)}"]`;
const visible = (element: Element) => element.getClientRects().length > 0;

/** 본문 안에서 변경이 놓인 높이. 전체에 대한 비율이다 */
export interface ChangePlace {
  change: string;
  ratio: number;
}

/** 화면이 그려지고 크기가 달라질 때마다 바뀐 곳의 자리를 다시 잰다 */
export function useChangePlaces(content: RefObject<HTMLElement | null>, key: unknown): readonly ChangePlace[] {
  const [places, setPlaces] = useState<readonly ChangePlace[]>([]);
  useLayoutEffect(() => {
    const root = content.current;
    if (!root) return;
    let frame = 0;
    const measure = () => {
      const start = root.getBoundingClientRect().top - root.scrollTop;
      const found = new Map<string, number>();
      for (const element of root.querySelectorAll<HTMLElement>('[data-change]')) {
        const change = element.dataset.change!;
        if (!found.has(change) && visible(element)) found.set(change, Math.round(((element.getBoundingClientRect().top - start) / Math.max(1, root.scrollHeight)) * 1000) / 1000);
      }
      const next = [...found].map(([change, ratio]) => ({ change, ratio }));
      setPlaces((before) => (JSON.stringify(before) === JSON.stringify(next) ? before : next));
    };
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measure();
    const sizes = new ResizeObserver(later);
    const watch = () => [root, ...root.children].forEach((element) => sizes.observe(element));
    watch();
    const changes = new MutationObserver(() => {
      watch();
      later();
    });
    changes.observe(root, { subtree: true, childList: true, attributeFilter: ['data-change'] });
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      changes.disconnect();
    };
  }, [content, key]);
  return places;
}

/** 변경이 있는 자리로 옮긴다. 아직 그려지지 않았으면 그려질 때까지 기다린다 */
export function useJump(content: RefObject<HTMLElement | null>): (change: string) => void {
  const [target, setTarget] = useState<{ change: string } | null>(null);
  useEffect(() => {
    const root = content.current;
    if (!root || !target) return;
    let frame = 0;
    const go = () => {
      const show = () => {
        const found = [...root.querySelectorAll(selector(target.change))].find(visible);
        found?.scrollIntoView({ block: 'center' });
        return found !== undefined;
      };
      if (!show()) return false;
      // 옮겨 간 뒤에야 그려지는 화면은 높이가 조금 달라진다
      frame = requestAnimationFrame(() => (frame = requestAnimationFrame(show)));
      return true;
    };
    if (go()) return () => cancelAnimationFrame(frame);
    const drawn = new MutationObserver(() => go() && drawn.disconnect());
    drawn.observe(root, { subtree: true, childList: true, attributeFilter: ['data-change'] });
    return () => {
      cancelAnimationFrame(frame);
      drawn.disconnect();
    };
  }, [content, target]);
  return useCallback((change) => setTarget({ change }), []);
}
