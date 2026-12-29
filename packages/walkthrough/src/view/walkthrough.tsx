import { Button } from 'design-kit/core/inputs/button';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Tour, TourEnd } from '../contract/types';
import { placeCard, type Box } from '../core/place';

const WAIT_MS = 3000;
/** 짚은 것을 눌러서 열리는 것은 늦게 뜰 수 있다 */
const WAIT_AFTER_CLICK_MS = 15_000;
const AROUND = 4;
const boxOf = (element: Element): Box => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { left: left - AROUND, top: top - AROUND, width: width + AROUND * 2, height: height + AROUND * 2 };
};
const visible = (selector: string) => [...document.querySelectorAll(selector)].find((element) => element.getClientRects().length > 0) ?? null;
/** 나타날 때까지 잠깐 기다린다 */
async function waitFor(selector: string, wait: number, signal: AbortSignal): Promise<Element | null> {
  for (const until = performance.now() + wait; !signal.aborted; ) {
    const found = visible(selector);
    if (found || performance.now() > until) return found;
    await new Promise(requestAnimationFrame);
  }
  return null;
}

/** 단계를 하나씩 짚는다. 짚은 것은 그대로 눌린다 */
export function Walkthrough({ tour, onClose }: { tour: Tour; onClose: (how: TourEnd) => void }) {
  const [at, setAt] = useState({ index: 0, step: 1, wait: WAIT_MS });
  const [shown, setShown] = useState<{ index: number; element: Element | null } | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => void (close.current = onClose), [onClose]);

  const go = useCallback((from: number, step: 1 | -1, wait = WAIT_MS) => (from + step >= tour.steps.length ? close.current('finished') : setAt({ index: Math.max(0, from + step), step, wait })), [tour]);
  const step = tour.steps[at.index]!;

  useEffect(() => {
    const leaving = new AbortController();
    void (async () => {
      await step.before?.();
      const element = step.target ? await waitFor(step.target, at.wait, leaving.signal) : null;
      if (leaving.signal.aborted) return;
      // 짚을 것이 없으면 가던 쪽으로 지나간다. 맨 앞까지 없으면 앞으로 돈다
      if (step.target && !element) return go(at.index, at.step === -1 && at.index > 0 ? -1 : 1);
      element?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      setShown({ index: at.index, element });
    })();
    return () => leaving.abort();
  }, [step, at, go]);

  const isShown = shown?.index === at.index;
  const element = isShown ? shown.element : null;
  useEffect(() => {
    if (!isShown) return;
    let frame = 0;
    let last = '';
    // 칸이 열리고 닫히는 동안에도 따라간다
    const follow = () => {
      const next = element?.isConnected ? boxOf(element) : null;
      const key = JSON.stringify([next, innerWidth, innerHeight]);
      if (key !== last) {
        last = key;
        setBox(next);
        if (card.current) setPlace(placeCard(next, { width: card.current.offsetWidth, height: card.current.offsetHeight }, { width: innerWidth, height: innerHeight }));
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [isShown, element]);
  useEffect(() => {
    if (!element || step.advance !== 'click') return;
    const next = () => go(at.index, 1, WAIT_AFTER_CLICK_MS);
    element.addEventListener('click', next);
    return () => element.removeEventListener('click', next);
  }, [element, step, at.index, go]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const isTyping = event.target instanceof Element && event.target.closest('input, textarea, [contenteditable="true"]');
      if (event.key === 'Escape') close.current('skipped');
      else if (!isTyping && event.key === 'ArrowRight') go(at.index, 1);
      else if (!isTyping && event.key === 'ArrowLeft' && at.index > 0) go(at.index, -1);
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, [at.index, go]);
  useLayoutEffect(() => {
    if (isShown) card.current?.focus({ preventScroll: true });
  }, [isShown, at.index]);

  if (!isShown) return null;
  const isLast = at.index === tour.steps.length - 1;
  return (
    <>
      <div className="wt-hole" data-empty={!box || undefined} style={box ? { left: box.left, top: box.top, width: box.width, height: box.height } : undefined} />
      <div ref={card} className="wt-card" role="dialog" aria-label={`${tour.title}: ${step.title}`} tabIndex={-1} style={{ left: place?.left ?? 0, top: place?.top ?? 0, visibility: place ? 'visible' : 'hidden' }}>
        <p className="wt-count">{at.index + 1} / {tour.steps.length}</p>
        <h2>{step.title}</h2>
        <p>{step.body}</p>
        <div className="wt-actions">
          <Button size="sm" variant="ghost" onClick={() => close.current('skipped')}>그만 보기</Button>
          <span />
          {at.index > 0 && <Button size="sm" variant="outline" onClick={() => go(at.index, -1)}>이전</Button>}
          {step.advance === 'click' ? <Button size="sm" variant="outline" onClick={() => go(at.index, 1)}>건너뛰기</Button> : <Button size="sm" onClick={() => go(at.index, 1)}>{isLast ? '마치기' : '다음'}</Button>}
        </div>
      </div>
    </>
  );
}
