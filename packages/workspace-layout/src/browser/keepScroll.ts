/**
 * 숨은 탭은 화면에서 떼어 냈다가 다시 붙이는데, 떼어 낸 요소는 스크롤이 0으로 돌아가고 그 사실을 알리지도 않는다.
 * 그러면 보던 자리를 잃고, 보이는 줄만 그리는 목록은 빈 화면이 된다. 붙이는 순간 보던 자리로 되돌린다.
 */
export function keepScroll(host: HTMLElement): () => void {
  const places = new WeakMap<Element, { top: number; left: number }>();
  /** 닫은 탭의 요소를 붙잡지 않는다 */
  const known = new Set<WeakRef<Element>>();

  const remember = ({ target }: Event) => {
    if (!(target instanceof Element)) return;
    if (!places.has(target)) known.add(new WeakRef(target));
    places.set(target, { top: target.scrollTop, left: target.scrollLeft });
  };

  const observer = new MutationObserver((records) => {
    const added = records.flatMap((record) => [...record.addedNodes]).filter((node) => node instanceof Element);
    if (added.length === 0) return;
    for (const ref of known) {
      const element = ref.deref();
      if (!element) known.delete(ref);
      else if (element.isConnected && added.some((node) => node.contains(element))) {
        const place = places.get(element)!;
        // 붙이면서 이미 다른 자리로 옮겼으면 그대로 둔다
        if (element.scrollTop === 0 && element.scrollLeft === 0) element.scrollTo({ ...place, behavior: 'instant' });
      }
    }
  });

  // scroll은 위로 올라오지 않으므로 내려가는 길에 받는다
  host.addEventListener('scroll', remember, { capture: true, passive: true });
  observer.observe(host, { childList: true, subtree: true });
  return () => {
    host.removeEventListener('scroll', remember, { capture: true });
    observer.disconnect();
  };
}
