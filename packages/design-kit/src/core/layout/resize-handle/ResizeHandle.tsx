import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '../../../shared/cn';
import './resize-handle.css';

const KEY_STEP = 16;

export interface ResizeHandleProps {
  label: string;
  /** 지금의 크기(px) */
  value: number;
  min: number;
  max: number;
  /** 크기를 바꾸는 칸의 어느 쪽 가장자리인가. left·right는 너비, top·bottom은 높이 */
  edge?: 'left' | 'right' | 'top' | 'bottom';
  /** 주면 두 번 눌러 이 크기로 되돌린다 */
  initialValue?: number;
  /** 끄는 동안에도 온다 */
  onChange: (next: number) => void;
  /** 끌기를 놓거나 글쇠로 바꾼 뒤 한 번. 저장은 여기서 한다 */
  onCommit?: (next: number) => void;
  className?: string;
}

/** 칸의 가장자리를 끌어 크기를 바꾼다. position이 있는 칸 안에 둔다 */
export function ResizeHandle({ label, value, min, max, edge = 'right', initialValue, onChange, onCommit, className }: ResizeHandleProps) {
  const drag = useRef<{ from: number; size: number; last: number | null } | null>(null);
  const isWidth = edge === 'left' || edge === 'right';
  const outward = edge === 'right' || edge === 'bottom' ? 1 : -1;
  const clamp = (next: number) => Math.round(Math.min(max, Math.max(min, next)));
  const at = (event: PointerEvent) => (isWidth ? event.clientX : event.clientY);

  const jump = (next: number) => {
    onChange(clamp(next));
    onCommit?.(clamp(next));
  };
  const finish = () => {
    const last = drag.current?.last ?? null;
    drag.current = null;
    if (last !== null) onCommit?.(last);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const toward = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    const isAlong = isWidth ? /Left|Right/ : /Up|Down/;
    if (toward === undefined || !isAlong.test(event.key)) return;
    event.preventDefault();
    jump(value + KEY_STEP * toward * outward);
  };

  return (
    <div
      role="separator"
      aria-orientation={isWidth ? 'vertical' : 'horizontal'}
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      data-edge={edge}
      className={cn('dd-resize-handle', className)}
      onDoubleClick={initialValue === undefined ? undefined : () => jump(initialValue)}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { from: at(event), size: value, last: null };
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        const next = clamp(drag.current.size + (at(event) - drag.current.from) * outward);
        if (next === (drag.current.last ?? drag.current.size)) return;
        drag.current.last = next;
        onChange(next);
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onKeyDown={onKeyDown}
    />
  );
}
