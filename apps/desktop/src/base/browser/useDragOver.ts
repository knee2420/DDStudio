import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { DisposableStore } from '../common/lifecycle';
import { listen } from './dom';

/**
 * 끌어 온 것이 위에 있는 동안 켜지는 표시. 받을 것이면 `enter`를 부르고, 놓으면 `end`를 부른다.
 * 다른 곳에서 시작한 끌기를 Esc로 그만두면 이 상자에는 아무 신호도 오지 않으므로 창에서 끝을 듣는다
 */
export function useDragOver() {
  const [isOver, setIsOver] = useState(false);
  useEffect(() => {
    if (!isOver) return;
    const end = () => setIsOver(false);
    const store = new DisposableStore();
    store.add(listen(window, 'dragend', end, { capture: true }));
    // 끌던 것이 화면에서 사라졌거나 앱 밖에서 끌어 왔으면 dragend가 오지 않는다. 단추를 뗀 채 움직이면 끝난 것이다
    store.add(listen(window, 'pointermove', ({ buttons }) => buttons === 0 && end(), { capture: true }));
    return () => store.dispose();
  }, [isOver]);
  const drag = useMemo(
    () => ({
      enter: () => setIsOver(true),
      leave: ({ relatedTarget, currentTarget }: DragEvent) => !currentTarget.contains(relatedTarget as Node | null) && setIsOver(false),
      end: () => setIsOver(false),
    }),
    [],
  );
  return { isOver, ...drag };
}
