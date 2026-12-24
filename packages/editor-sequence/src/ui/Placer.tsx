import { Plus } from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { Gap } from '../core/layout';

/** 끼울 화살표의 양 끝을 고르는 중. from과 to는 세로줄의 순서 */
export interface Placing {
  gap: Pick<Gap, 'parentId' | 'afterId'>;
  from: number;
  to: number;
  step: 'from' | 'to';
}

export interface PlacerProps {
  placing: Placing;
  /** 비워 둔 줄의 위쪽 */
  y: number;
  height: number;
  /** 화살표가 그 줄에서 놓이는 높이 */
  line: number;
  names: string[];
  x: (lane: number) => number;
  laneAt: (event: PointerEvent) => number;
  arrow: ReactNode;
  onChange: (next: Placing | null) => void;
  onDone: (from: number, to: number) => void;
}

/** 보내는 곳을 바꾸면 받는 곳도 어색하지 않게 옮긴다 */
const withFrom = (placing: Placing, from: number, count: number): Placing => ({
  ...placing,
  from,
  to: placing.to !== from ? placing.to : from + 1 < count ? from + 1 : Math.max(from - 1, 0),
});

/** 그림 전체를 덮고 마우스와 자판을 받는다. 어디를 눌러도 가장 가까운 세로줄이 골라진다 */
export function Placer({ placing, y, height, line, names, x, laneAt, arrow, onChange, onDone }: PlacerProps) {
  const cover = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  /** 보내는 곳을 막 누른 자리에서는 조금 흔들려도 받는 곳을 바꾸지 않는다 */
  const left = useRef(true);
  const held = useRef(false);
  const { step, from, to } = placing;
  const active = step === 'from' ? from : to;

  useEffect(() => {
    cover.current?.focus({ preventScroll: true });
    row.current?.scrollIntoView({ block: 'nearest' });
  }, []);

  const pick = (lane: number) => onChange(step === 'from' ? withFrom(placing, lane, names.length) : { ...placing, to: lane });
  const follow = (event: PointerEvent) => {
    const lane = laneAt(event);
    if (step === 'to' && !left.current) {
      if (lane === from) return;
      left.current = true;
    }
    if (lane !== active) pick(lane);
  };
  const press = (event: PointerEvent) => {
    if (event.button !== 0) return;
    // 초점을 빼앗기지 않아야 이어서 자판을 쓸 수 있다
    event.preventDefault();
    if (step !== 'from') return;
    left.current = false;
    held.current = true;
    onChange({ ...withFrom(placing, laneAt(event), names.length), step: 'to' });
  };
  const release = (event: PointerEvent) => {
    if (event.button !== 0 || step !== 'to') return;
    const first = held.current;
    held.current = false;
    // 누른 채 다른 세로줄까지 끌었으면 놓는 곳이 받는 곳이다
    if (!first || left.current) onDone(from, left.current ? laneAt(event) : to);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === 'Tab') return;
    event.preventDefault();
    if (event.key === 'ArrowLeft') pick(Math.max(active - 1, 0));
    else if (event.key === 'ArrowRight') pick(Math.min(active + 1, names.length - 1));
    else if (event.key === 'Escape') onChange(step === 'to' ? { ...placing, step: 'from' } : null);
    else if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) {
      if (step === 'to') return onDone(from, to);
      left.current = true;
      onChange({ ...placing, step: 'to' });
    }
  };

  return (
    <div
      ref={cover}
      className="dd-seq-placer"
      role="application"
      aria-label="화살표 끼우기"
      tabIndex={0}
      onPointerDown={press}
      onPointerMove={follow}
      onPointerUp={release}
      onKeyDown={onKeyDown}
      // 다른 창에 다녀온 것은 그만둔 것이 아니다
      onBlur={() => document.activeElement !== cover.current && onChange(null)}
    >
      <div ref={row} className="dd-seq-place-row" style={{ top: y, height }}>
        {arrow}
        <i className="dd-seq-place-dot" style={{ left: x(from) - 5, top: line - 5 }} />
        <span className="dd-seq-place-handle" data-step={step} style={{ left: x(active) - 11, top: line - 11 }}>
          <Plus size={14} />
        </span>
        <p className="dd-seq-place-hint" role="status" style={{ left: x(active) }}>
          <strong>{step === 'from' ? '보내는 곳' : '받는 곳'}</strong> {names[from]} → {names[to]}
        </p>
      </div>
    </div>
  );
}
