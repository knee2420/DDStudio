import './anchoredPopover.css';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { DocumentLayerProps } from '../../editor/browser/documentLayers';
import type { AnchorPlace } from '../../editor/browser/useAnchorRanges';

/** 글의 한 자리 아래에 뜨는 창. 바깥을 누르거나 Esc면 닫힌다 */
export function AnchoredPopover({ view, place, left, width, label, inside, onClose, children }: { view: DocumentLayerProps['view']; /** null이면 보이는 곳의 위쪽에 */ place: AnchorPlace | null; left: number; width: number; label: string; /** 눌러도 닫지 않을 곳 */ inside: string; onClose: () => void; children: ReactNode }) {
  const own = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const ignored = useRef(inside);
  ignored.current = inside;
  const [top, setTop] = useState<number | null>(null);
  const wanted = place?.bottom ?? null;
  // 아래가 모자라면 위로 올린다
  useLayoutEffect(() => {
    const box = view.element;
    const height = own.current?.offsetHeight ?? 0;
    const visible = { from: box.scrollTop + 8, to: box.scrollTop + box.clientHeight - height - 8 };
    setTop(Math.max(visible.from, Math.min(wanted === null ? visible.from + 40 : wanted + 6, visible.to)));
  }, [view, wanted]);
  useEffect(() => {
    const down = ({ target }: MouseEvent) => {
      const element = target as Element;
      if (!own.current?.contains(element) && !element.closest(`${ignored.current}, [role="menu"], .app-explorer, [role="dialog"], [role="alertdialog"], .app-upgrade`)) close.current();
    };
    const key = (event: KeyboardEvent) => event.key === 'Escape' && !event.defaultPrevented && close.current();
    // 고르자마자 사라지는 목록이 있어, 사라지기 전에 본다
    document.addEventListener('mousedown', down, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down, true);
      document.removeEventListener('keydown', key);
    };
  }, []);
  return <div ref={own} className="app-popover" role="dialog" aria-label={label} style={{ top: top ?? 0, left: Math.max(8, left), width, visibility: top === null ? 'hidden' : undefined }}>{children}</div>;
}
