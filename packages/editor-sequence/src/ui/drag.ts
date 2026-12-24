/** 끌기를 시작했을 때 보이는 곳의 가장자리에 이만큼 다가가면 저절로 밀린다 */
const EDGE = 28;

interface Track {
  move: (event: PointerEvent) => void;
  up: (event: PointerEvent) => void;
  cancel: () => void;
  /** 가장자리로 끌면 밀어 볼 상자. top은 위쪽에 늘 떠 있는 것의 높이 */
  scroll: { element: HTMLElement; top: number };
}

/** 누른 채 움직이는 동안을 따라간다. Esc를 누르거나 끊기면 cancel */
export function trackPointer(on: Track): void {
  const stop = new AbortController();
  const { signal } = stop;
  const { element, top } = on.scroll;
  let last: PointerEvent | null = null;
  const end = (then: () => void) => {
    stop.abort();
    then();
  };
  window.addEventListener(
    'pointermove',
    (event) => {
      // 끄는 사이에 그림이 닫혔다
      if (!element.isConnected) return end(on.cancel);
      last = event;
      on.move(event);
    },
    { signal },
  );
  window.addEventListener('pointerup', (event) => end(() => on.up(event)), { signal });
  window.addEventListener('pointercancel', () => end(on.cancel), { signal });
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      end(on.cancel);
    },
    { signal, capture: true },
  );

  const push = (at: number, start: number, finish: number) => {
    const over = at < start + EDGE ? at - start - EDGE : at > finish - EDGE ? at - finish + EDGE : 0;
    return Math.max(-12, Math.min(12, over / 3));
  };
  const frame = () => {
    if (signal.aborted || !element.isConnected) return;
    if (last) {
      const box = element.getBoundingClientRect();
      const before = [element.scrollLeft, element.scrollTop];
      element.scrollBy(push(last.clientX, box.left, box.right), push(last.clientY, box.top + top, box.bottom));
      if (element.scrollLeft !== before[0] || element.scrollTop !== before[1]) on.move(last);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
