import { CornerDownRight, Eye, EyeOff, GripVertical, ListChecks, NotebookPen, Plus, Repeat, StickyNote, TriangleAlert, X } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { gapsFor, moveTo, renameLane, topmost } from '../core/edit';
import { nearestGap, ROW, settle, type Gap, type Layout, type Row } from '../core/layout';
import { flatten, formatArrow, formatCall, formatGroup, frameOf, laneName, oneLine } from '../core/read';
import type { Arrow, Item, Lane, Sequence, SequencePort } from '../core/types';
import { isLaneNeeded, type CallInfo } from '../core/calls';
import type { Change } from '../core/compare';
import { CallView } from './CallView';
import { trackPointer } from './drag';
import { InlineEdit } from './InlineEdit';
import { SequenceMenu, type MenuEntry } from './Menu';
import { Placer, type Placing } from './Placer';

const LEFT = 44;
const LANE = 212;
/** 이만큼 움직여야 끌기로 본다 */
const SLOP = 5;
/** 화살표가 자기 줄에서 놓이는 높이 */
const LINE = 32;
/** 세로줄 이름 칸의 높이 */
const HEAD = 48;
/** 세로줄에 이만큼 다가가면 달라붙는다 */
const SNAP = 34;
/** 목록에서 이만큼 머물면 그 자리로 그림을 옮긴다 */
const FOLLOW_MS = 180;

/** 오른쪽 단추로 누른 것 */
export type MenuTarget = { kind: 'items'; ids: string[] } | { kind: 'lane'; name: string } | { kind: 'blank'; gap: Gap };

export interface CanvasProps {
  port: SequencePort;
  sequence: Sequence;
  layout: Layout;
  names: readonly string[];
  calls: ReadonlyMap<string, CallInfo>;
  /** 처음 열 때 보일 줄 */
  reveal: string | undefined;
  selected: string[];
  /** 지난 버전을 보는 중이라 고르기만 된다 */
  locked: boolean;
  /** 앞 버전과 달라진 줄 */
  changes: ReadonlyMap<string, Change> | null;
  /** 오른쪽 목록에서 가리킨 줄 */
  pointed: string | null;
  /** 고치고 있는 줄의 id, 세로줄이면 `lane:이름` */
  editing: string | null;
  onSelect: (ids: string[]) => void;
  onEdit: (id: string | null) => void;
  placing: Placing | null;
  suggest: (gap: Gap) => Placing;
  menu: (target: MenuTarget) => MenuEntry[];
  onPlace: (placing: Placing | null) => void;
  onAddArrow: (gap: Placing['gap'], from: string, to: string) => void;
  onAddComment: (gap: Gap) => void;
  /** 없으면 부를 것이 없는 곳이다. button은 누른 단추 */
  onAddCall?: (gap: Gap, button: Element) => void;
  onToggleCall: (id: string) => void;
  onOpenCall: (id: string) => void;
}

/** 끄는 동안 보이는 것 */
type Ghost =
  /** 화살표의 끝이나 전체를 옆으로. id가 없으면 새로 그리는 중. x1, x2는 지금 보이는 양 끝 */
  | { kind: 'line'; id?: string; y: number; from: number; to: number; x1: number; x2: number; at: number }
  /** 줄을 들어 위아래로 */
  | { kind: 'rows'; ids: string[]; dy: number; gap?: Gap }
  /** 빈 곳을 끌어 여러 개를 고르는 상자 */
  | { kind: 'box'; left: number; top: number; width: number; height: number }
  | { kind: 'lane'; name: string; dx: number; index: number | null };

export function Canvas({ port, sequence, layout, names, calls, reveal, selected, locked, changes, pointed, editing, onSelect, onEdit, placing, suggest, menu, onPlace, onAddArrow, onAddComment, onAddCall, onToggleCall, onOpenCall }: CanvasProps) {
  const surface = useRef<HTMLDivElement>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  /** +에 마우스를 올린 자리. 누르기 전에 무엇이 생길지 미리 보인다 */
  const [hint, setHint] = useState<Gap | null>(null);
  const { lanes } = sequence;
  const placeAt = placing && layout.gaps.find((gap) => gap.parentId === placing.gap.parentId && gap.afterId === placing.gap.afterId);
  const hinted = hint && !placing && !ghost && layout.gaps.includes(hint) ? { y: hint.y, ...suggest(hint) } : null;
  const x = (index: number) => LEFT + LANE * (index + 0.5);
  const laneAt = (name: string) => lanes.findIndex((lane) => lane.name === name);
  // 맨 오른쪽 세로줄이 자기에게 보내면 글이 그 오른쪽에 놓인다
  const isWide = layout.rows.some(({ item }) => item.kind === 'arrow' && item.from === item.to && laneAt(item.from) === lanes.length - 1);
  const width = LEFT + LANE * Math.max(lanes.length, 1) + (isWide ? 150 : 24);
  const height = layout.height + 48;

  const pointedRow = layout.rows.find((row) => row.item.id === pointed);
  const [pointedY, pointedHeight] = [pointedRow?.y, pointedRow?.height ?? 0];
  useEffect(() => {
    if (pointedY === undefined) return;
    // 목록을 훑고 지나갈 때마다 그림이 움직이지 않게 잠깐 머문 것만 따라간다
    const timer = setTimeout(() => {
      const box = surface.current!.parentElement!;
      const shown = box.clientHeight - HEAD;
      if (pointedY >= box.scrollTop && pointedY + pointedHeight <= box.scrollTop + shown) return;
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      box.scrollTo({ top: pointedY - shown / 3, behavior: still ? 'auto' : 'smooth' });
    }, FOLLOW_MS);
    return () => clearTimeout(timer);
  }, [pointedY, pointedHeight]);

  const revealY = layout.rows.find((row) => row.item.id === reveal)?.y;
  const [startY] = useState(revealY);
  useEffect(() => {
    if (startY === undefined) return;
    const box = surface.current!.parentElement!;
    box.scrollTop = startY - (box.clientHeight - HEAD) / 3;
  }, [startY]);

  const point = (event: { clientX: number; clientY: number }) => {
    const box = surface.current!.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const scroll = () => ({ element: surface.current!.parentElement!, top: HEAD });
  /** 마우스를 따라가다 세로줄 가까이에서 달라붙는다 */
  const snap = (at: number) => {
    const near = x(nearestLane(at));
    return Math.abs(near - at) < SNAP ? near : Math.min(Math.max(at, x(0) - 24), x(lanes.length - 1) + 24);
  };
  const nearestLane = (at: number) => Math.min(Math.max(Math.floor((at - LEFT) / LANE), 0), lanes.length - 1);

  const drawArrow = (event: ReactPointerEvent, gap: Gap, from: number) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const start = event.clientX;
    let to: number | null = null;
    trackPointer({
      scroll: scroll(),
      move: (now) => {
        const at = point(now).x;
        // 제자리로 가는 화살표는 옆으로 조금 끌었다 놓아 만든다
        to = to === null && Math.abs(now.clientX - start) < 24 ? null : nearestLane(at);
        const tip = snap(at);
        setGhost({ kind: 'line', y: gap.y, from, to: to ?? from, x1: x(from), x2: to === null ? at : tip, at: tip });
      },
      up: () => {
        setGhost(null);
        if (to !== null) onAddArrow(gap, lanes[from].name, lanes[to].name);
      },
      cancel: () => setGhost(null),
    });
  };

  const moveEnd = (event: ReactPointerEvent, arrow: Arrow, end: 'from' | 'to', y: number) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    surface.current?.focus({ preventScroll: true });
    onSelect([arrow.id]);
    const fixed = laneAt(end === 'from' ? arrow.to : arrow.from);
    const was = laneAt(arrow[end]);
    const start = event.clientX;
    let now = was;
    let moved = false;
    trackPointer({
      scroll: scroll(),
      move: (to) => {
        if (!moved && Math.abs(to.clientX - start) < SLOP) return;
        moved = true;
        const at = snap(point(to).x);
        now = nearestLane(point(to).x);
        setGhost({
          kind: 'line',
          id: arrow.id,
          y,
          from: end === 'from' ? now : fixed,
          to: end === 'to' ? now : fixed,
          x1: end === 'from' ? at : x(fixed),
          x2: end === 'to' ? at : x(fixed),
          at,
        });
      },
      up: () => {
        setGhost(null);
        if (now !== was) port.apply([{ op: 'replace', id: arrow.id, text: formatArrow({ ...arrow, [end]: lanes[now].name }) }]);
      },
      cancel: () => setGhost(null),
    });
  };

  /** Shift나 Ctrl을 누른 채 고르기. 그렇게 골랐으면 true */
  const chooseRow = (event: ReactPointerEvent, item: Item): boolean => {
    const many = event.ctrlKey || event.metaKey;
    if (event.shiftKey && selected.length > 0) {
      const order = layout.rows.flatMap((row) => (row.inside ? [] : [row.item.id]));
      const [a, b] = [order.indexOf(selected[0]), order.indexOf(item.id)].sort((one, two) => one - two);
      // 처음 고른 것이 맨 앞에 남아야 이어서 늘리고 줄일 수 있다
      onSelect([selected[0], ...order.slice(a, b + 1).filter((id) => id !== selected[0])]);
      return true;
    }
    if (many) onSelect(selected.includes(item.id) ? selected.filter((id) => id !== item.id) : [...selected, item.id]);
    return many;
  };

  /** 빈 곳을 끌면 상자에 걸린 것을 모두 고른다. 끌지 않고 놓으면 onClick */
  const selectBox = (event: ReactPointerEvent, onClick: () => void) => {
    const start = point(event);
    const before = event.shiftKey || event.ctrlKey || event.metaKey ? selected : [];
    let moved = false;
    trackPointer({
      scroll: scroll(),
      move: (now) => {
        const at = point(now);
        if (!moved && Math.hypot(at.x - start.x, at.y - start.y) < SLOP) return;
        moved = true;
        const box = surface.current!.getBoundingClientRect();
        const clamp = (value: number, most: number) => Math.min(Math.max(value, 0), most);
        const [x1, x2] = [start.x, clamp(at.x, box.width)].sort((a, b) => a - b);
        const [y1, y2] = [start.y, clamp(at.y, box.height)].sort((a, b) => a - b);
        setGhost({ kind: 'box', left: x1, top: y1, width: x2 - x1, height: y2 - y1 });
        const hit = [...surface.current!.querySelectorAll('[data-row-id]')].flatMap((row) => {
          const body = row.querySelector('.dd-seq-grab')!.getBoundingClientRect();
          const touches = body.right >= box.left + x1 && body.left <= box.left + x2 && body.bottom >= box.top + y1 && body.top <= box.top + y2;
          return touches ? [row.getAttribute('data-row-id')!] : [];
        });
        onSelect([...before, ...hit.filter((id) => !before.includes(id))]);
      },
      up: () => {
        setGhost(null);
        if (!moved) onClick();
      },
      cancel: () => {
        setGhost(null);
        onSelect(selected);
      },
    });
  };
  const pressBlank = (event: ReactPointerEvent) => {
    if (event.button === 0 && event.target === event.currentTarget) selectBox(event, () => onSelect([]));
  };

  const pressRow = (event: ReactPointerEvent, item: Item) => {
    if (event.button !== 0) return;
    const { inside } = layout.rows.find((one) => one.item.id === item.id)!;
    if (inside) return selectBox(event, () => onSelect([inside]));
    // 줄에서 화살표나 글이 없는 곳은 빈 곳과 같다. 누르기만 하면 그 줄을 고른다
    if (!(event.target as HTMLElement).closest('.dd-seq-grab, .dd-seq-text')) {
      return selectBox(event, () => {
        if (!chooseRow(event, item)) onSelect([item.id]);
      });
    }
    if (chooseRow(event, item)) return;
    if (locked) return onSelect([item.id]);
    const held = selected.includes(item.id);
    if (!held) onSelect([item.id]);
    const ids = held ? topmost(sequence.items, selected) : [item.id];
    const free = gapsFor(layout.gaps, sequence.items, ids);
    const start = point(event);
    // 화살표 하나는 옆으로도 끌 수 있다. 양 끝이 함께 옆 세로줄로 옮겨 간다
    const arrow = item.kind === 'arrow' && ids.length === 1 ? item : null;
    const row = layout.rows.find((one) => one.item.id === item.id)!;
    let gap: Gap | undefined;
    let by = 0;
    let moved = false;
    trackPointer({
      scroll: scroll(),
      move: (now) => {
        const at = point(now);
        const dx = at.x - start.x;
        const dy = at.y - start.y;
        if (!moved && Math.hypot(dx, dy) < SLOP) return;
        moved = true;
        gap = undefined;
        by = 0;
        if (arrow && Math.abs(dx) > Math.abs(dy) * 2) {
          const [from, to] = [laneAt(arrow.from), laneAt(arrow.to)];
          const [least, most] = [-Math.min(from, to), lanes.length - 1 - Math.max(from, to)];
          by = Math.min(Math.max(Math.round(dx / LANE), least), most);
          const slid = Math.abs(dx - by * LANE) < SNAP ? by * LANE : Math.min(Math.max(dx, least * LANE - 24), most * LANE + 24);
          setGhost({ kind: 'line', id: arrow.id, y: row.y + LINE, from: from + by, to: to + by, x1: x(from) + slid, x2: x(to) + slid, at: (x(from) + x(to)) / 2 + slid });
          return;
        }
        gap = nearestGap(layout.gaps, at.y);
        if (gap && !free.includes(gap)) gap = undefined;
        setGhost({ kind: 'rows', ids, dy, gap });
      },
      up: () => {
        setGhost(null);
        if (gap) port.apply([moveTo(gap, ids)]);
        else if (arrow && by !== 0) {
          const [from, to] = [arrow.from, arrow.to].map((name) => lanes[laneAt(name) + by].name);
          port.apply([{ op: 'replace', id: arrow.id, text: formatArrow({ ...arrow, from, to }) }]);
        } else if (!moved && held) onSelect([item.id]);
      },
      cancel: () => setGhost(null),
    });
  };

  const pressLane = (event: ReactPointerEvent, lane: Lane, index: number) => {
    if (event.button !== 0 || lane.id === null || locked) return;
    const start = event.clientX;
    const from = point(event).x;
    let to: number | null = null;
    trackPointer({
      scroll: scroll(),
      move: (now) => {
        if (to === null && Math.abs(now.clientX - start) < SLOP) return;
        to = nearestLane(point(now).x);
        setGhost({ kind: 'lane', name: lane.name, dx: point(now).x - from, index: to === index ? null : to > index ? to + 1 : to });
      },
      up: () => {
        setGhost(null);
        if (to === null || to === index) return;
        const rest = lanes.filter((one) => one.id !== null && one !== lane);
        const before = to === 0 ? undefined : rest[Math.min(to, rest.length) - 1];
        port.apply([moveTo({ parentId: sequence.lanesId, afterId: before?.id ?? null }, [lane.id!])]);
      },
      cancel: () => setGhost(null),
    });
  };

  const finishLane = (lane: Lane, value: string | null) => {
    onEdit(null);
    const name = value === null ? '' : laneName(value);
    if (name && name !== lane.name && !lanes.some((one) => one.name === name)) port.apply(renameLane(sequence, lane.name, name));
  };
  const finishItem = (item: Item, value: string | null) => {
    onEdit(null);
    surface.current?.focus({ preventScroll: true });
    if (value === null) return;
    const label = oneLine(value);
    if (label === item.label || (item.kind === 'comment' && !label)) return;
    port.apply([{ op: 'replace', id: item.id, text: withLabel(item, label) }]);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // 화면이 함께 움직이지 않게 한다. 하는 일은 그림판이 정한다
    if (event.key.startsWith('Arrow') && event.target === surface.current) event.preventDefault();
  };

  const openMenu = (event: MouseEvent): MenuEntry[] | null => {
    if (locked) return null;
    const target = event.target as HTMLElement;
    // 글을 쓰는 칸에서는 브라우저의 붙여넣기 메뉴가 낫다
    if (target.closest('input')) return null;
    if (placing) onPlace(null);
    const name = target.closest<HTMLElement>('[data-lane-name]')?.dataset.laneName;
    if (name !== undefined) return menu({ kind: 'lane', name });
    const row = target.closest<HTMLElement>('[data-row-id], [data-inside]');
    const id = row?.dataset.rowId ?? row?.dataset.inside;
    // 자판의 메뉴 단추로 열면 고른 것의 메뉴다
    if (id === undefined && event.button !== 2 && selected.length > 0) return menu({ kind: 'items', ids: selected });
    if (id === undefined) return menu({ kind: 'blank', gap: nearestGap(layout.gaps, point(event).y)! });
    if (selected.includes(id)) return menu({ kind: 'items', ids: selected });
    onSelect([id]);
    return menu({ kind: 'items', ids: [id] });
  };

  const lifted = ghost?.kind === 'rows' ? new Set(flatten(flatten(sequence.items).filter((item) => ghost.ids.includes(item.id))).map((item) => item.id)) : null;
  const settling = ghost?.kind === 'rows' && ghost.gap ? settle(layout.rows, ghost.ids, ghost.gap) : null;
  const active = placing ?? (ghost?.kind === 'line' ? ghost : null);

  return (
    <SequenceMenu className="dd-seq-scroll" focus={surface} entries={openMenu}>
      <div className="dd-seq-lanes" style={{ width }}>
        {lanes.map((lane, index) => (
          <div
            key={lane.name}
            className="dd-seq-lane"
            style={{ left: x(index) - 80, transform: ghost?.kind === 'lane' && ghost.name === lane.name ? `translateX(${ghost.dx}px)` : undefined }}
            data-lane-name={lane.name}
            data-lifted={(ghost?.kind === 'lane' && ghost.name === lane.name) || undefined}
            data-unlisted={(lane.id === null && !lane.isBorrowed) || undefined}
            data-borrowed={lane.isBorrowed}
            data-active={(active && (index === active.from || index === active.to)) || undefined}
            title={lane.isBorrowed ? '펼친 원문에만 나오는 세로줄입니다' : lane.id === null ? '「세로줄」에 적혀 있지 않은 이름입니다. 두 번 눌러 고칩니다' : '두 번 누르면 이름 고치기, 끌면 옮기기'}
            onPointerDown={(event) => pressLane(event, lane, index)}
            onDoubleClick={() => !locked && !lane.isBorrowed && onEdit(`lane:${lane.name}`)}
          >
            {editing === `lane:${lane.name}` ? (
              <InlineEdit value={lane.name} label="세로줄 이름" onDone={(value) => finishLane(lane, value)} />
            ) : (
              <>
                <span>{lane.name}</span>
                {!locked && lane.id !== null && !isLaneNeeded(sequence, lane.name, calls) && (
                  <button
                    type="button"
                    aria-label={`${lane.name} 지우기`}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => port.apply([{ op: 'delete', id: lane.id!, recursively: true }])}
                  >
                    <X size={12} />
                  </button>
                )}
              </>
            )}
          </div>
        ))}
        {ghost?.kind === 'lane' && ghost.index !== null && <i className="dd-seq-lane-drop" style={{ left: LEFT + LANE * ghost.index }} />}
      </div>
      <div
        ref={surface}
        className="dd-seq-surface"
        data-empty={(layout.rows.length === 0 && !placing) || undefined}
        data-locked={locked || undefined}
        data-dragging={ghost ? '' : undefined}
        role="listbox"
        aria-label="순서"
        aria-multiselectable
        tabIndex={0}
        style={{ width, height }}
        data-boxing={ghost?.kind === 'box' || undefined}
        onKeyDown={onKeyDown}
        onPointerDown={pressBlank}
      >
        {lanes.map((lane, index) => (
          <i key={lane.name} className="dd-seq-life" style={{ left: x(index) }} />
        ))}
        {layout.rows.map((row) => (
          <RowView
            key={row.item.id}
            row={row}
            width={width}
            x={(name) => x(laneAt(name))}
            hasLane={(name) => laneAt(name) !== -1}
            call={calls.get(row.item.id)}
            onToggleCall={() => onToggleCall(row.item.id)}
            onOpenCall={() => onOpenCall(row.item.id)}
            unknown={row.item.kind === 'arrow' && isUnknown(row.item.name, names)}
            selected={selected.includes(row.item.id)}
            lift={lifted?.has(row.inside ?? row.item.id) && ghost?.kind === 'rows' ? ghost.dy : null}
            shift={settling?.offset(row.y) ?? 0}
            shiftEnd={settling?.offset(row.y + (row.boxHeight ?? row.height), true) ?? 0}
            bend={ghost?.kind === 'line' && ghost.id === row.item.id ? ghost : null}
            editing={editing === row.item.id}
            onPress={(event) => pressRow(event, row.item)}
            onEdit={() => (row.item.kind === 'call' ? onOpenCall(row.item.id) : !locked && !row.inside && onEdit(row.item.id))}
            change={changes?.get(row.item.id)}
            pointed={pointed === row.item.id}
            onDone={(value) => finishItem(row.item, value)}
            onMoveEnd={moveEnd}
            onToggle={() => row.item.kind === 'group' && port.apply([{ op: row.item.off ? 'uncomplete' : 'complete', id: row.item.id }])}
          />
        ))}
        {!ghost &&
          !placing &&
          !locked &&
          layout.gaps.map((gap) => (
            <div key={`${gap.parentId}:${gap.afterId}`} className="dd-seq-gap" style={{ top: gap.y - 7, left: gap.depth * 8 }} onPointerDown={pressBlank}>
              <button
                type="button"
                aria-label="여기에 단계 끼우기"
                title="여기에 단계 끼우기"
                onPointerEnter={() => setHint(gap)}
                onPointerLeave={() => setHint(null)}
                onFocus={() => setHint(gap)}
                onBlur={() => setHint(null)}
                onClick={() => {
                  setHint(null);
                  onPlace(suggest(gap));
                }}
              >
                <Plus size={12} />
              </button>
              <button type="button" className="dd-seq-gap-memo" aria-label="여기에 메모 넣기" title="여기에 메모 넣기" onClick={() => onAddComment(gap)}>
                <StickyNote size={11} />
              </button>
              {onAddCall && (
                <button type="button" className="dd-seq-gap-call" aria-label="여기에 부르기 넣기" title="여기에 부르기 넣기" onClick={(event) => onAddCall(gap, event.currentTarget)}>
                  <CornerDownRight size={11} />
                </button>
              )}
              {lanes.map((lane, index) => (
                <i
                  key={lane.name}
                  title="다른 세로줄로 끌어 화살표 그리기"
                  data-lane={lane.name}
                  style={{ left: x(index) - 8 - gap.depth * 8 }}
                  onPointerDown={(event) => drawArrow(event, gap, index)}
                />
              ))}
            </div>
          ))}
        {settling && <i className="dd-seq-slot" style={{ top: settling.slot.y, height: settling.slot.height, left: 4 + (ghost?.kind === 'rows' && ghost.gap ? ghost.gap.depth : 0) * 8 }} />}
        {ghost?.kind === 'line' && !ghost.id && (
          <svg className="dd-seq-ghost" width={width} height={40} style={{ top: ghost.y - 20 }}>
            <Line from={ghost.x1} to={ghost.x2} y={20} />
          </svg>
        )}
        {ghost?.kind === 'line' && (
          <p className="dd-seq-place-hint" role="status" style={{ left: ghost.at, top: ghost.y - 58 }}>
            {lanes[ghost.from].name} → {lanes[ghost.to].name}
            {ghost.from === ghost.to && ' (자기에게)'}
          </p>
        )}
        {ghost?.kind === 'box' && <i className="dd-seq-marquee" style={{ left: ghost.left, top: ghost.top, width: ghost.width, height: ghost.height }} />}
        {hinted && (
          <svg className="dd-seq-ghost dd-seq-hint" width={width} height={40} style={{ top: hinted.y - 20 }}>
            <Line from={x(hinted.from)} to={x(hinted.to)} y={20} />
          </svg>
        )}
        {placing && placeAt && (
          <Placer
            placing={placing}
            y={placeAt.y}
            height={ROW.arrow}
            line={LINE}
            names={lanes.map((lane) => lane.name)}
            x={x}
            laneAt={(event) => nearestLane(point(event).x)}
            arrow={
              <svg className="dd-seq-ghost" data-step={placing.step} width={width} height={ROW.arrow}>
                <Line from={x(placing.from)} to={x(placing.to)} y={LINE} />
              </svg>
            }
            onChange={onPlace}
            onDone={(from, to) => onAddArrow(placing.gap, lanes[from].name, lanes[to].name)}
          />
        )}
        {layout.rows.length === 0 && !placing && !locked && <p className="dd-seq-empty">세로줄 위의 점을 다른 세로줄로 끌어 첫 화살표를 그리세요</p>}
      </div>
    </SequenceMenu>
  );
}

const CHANGE_TEXT: Record<Change['kind'], string> = { new: '새로', changed: '고침', moved: '옮김', removed: '뺌' };

/** 예) 이름 : 됐음 ⇒ 고쳤다고 답하기 */
export const describeChange = ({ kind, details }: Change): string =>
  kind === 'new' ? '새로 넣음' : kind === 'removed' ? '뺌' : details.map(({ field, from, to }) => `${field} : ${from || '없음'} ⇒ ${to || '없음'}`).join('\n');

export const isUnknown = (name: string, names: readonly string[]) => name !== '' && names.length > 0 && !names.includes(name);

export const withLabel = (item: Item, label: string): string =>
  item.kind === 'arrow' ? formatArrow({ ...item, label }) : item.kind === 'group' ? formatGroup(label) : item.kind === 'call' ? formatCall({ ...item, label }) : label;

interface RowViewProps {
  row: Row;
  width: number;
  x: (lane: string) => number;
  hasLane: (lane: string) => boolean;
  call: CallInfo | undefined;
  onToggleCall: () => void;
  onOpenCall: () => void;
  unknown: boolean;
  change?: Change;
  pointed: boolean;
  selected: boolean;
  editing: boolean;
  /** 들려 있으면 움직인 거리 */
  lift: number | null;
  /** 들린 줄에 자리를 비켜 주는 거리. 묶음은 끝 쪽이 따로 움직인다 */
  shift: number;
  shiftEnd: number;
  /** 옆으로 끄는 중이면 지금 보이는 양 끝 */
  bend: { x1: number; x2: number } | null;
  onPress: (event: ReactPointerEvent) => void;
  onEdit: () => void;
  onDone: (value: string | null) => void;
  onMoveEnd: (event: ReactPointerEvent, arrow: Arrow, end: 'from' | 'to', y: number) => void;
  onToggle: () => void;
}

function RowView({ row, width, x, hasLane, call, onToggleCall, onOpenCall, unknown, change, pointed, selected, editing, lift, shift, shiftEnd, bend, onPress, onEdit, onDone, onMoveEnd, onToggle }: RowViewProps) {
  const { item, y, height, depth, inside } = row;
  const frame = item.kind === 'group' ? frameOf(item.label) : null;
  const badge = change && (
    <em className="dd-seq-changed" data-kind={change.kind} title={describeChange(change)}>
      {CHANGE_TEXT[change.kind]}
    </em>
  );
  const label = editing ? <InlineEdit value={item.label} label="이름" onDone={onDone} /> : (
    <span className="dd-seq-label">
      {badge}
      {frame ? (
        <>
          <b className="dd-seq-frame" title={frame.kind === 'loop' ? '이 안을 되풀이한다' : '이 가운데 필요한 것만 고른다. 위아래는 차례가 아니다'}>
            {frame.kind === 'loop' ? <Repeat size={12} /> : <ListChecks size={12} />}
            {frame.name}
          </b>
          {frame.rule}
        </>
      ) : (
        item.label || '이름 없음'
      )}
      {item.note && <NotebookPen size={11} aria-label="메모 있음" />}
    </span>
  );
  const place = (top: number): CSSProperties => ({ top, transform: `translateY(${lift ?? shift}px)` });
  const common = {
    'data-lifted': lift !== null || undefined,
    role: 'option',
    'aria-selected': selected,
    'aria-label': item.kind === 'arrow' ? `${item.from}에서 ${item.to}로, ${item.label}` : item.label,
    ...(inside ? { 'data-inside': inside } : { 'data-row-id': item.id }),
    'data-changed': change?.kind,
    'data-pointed': pointed || undefined,
    title: item.note || undefined,
    onPointerDown: onPress,
    onDoubleClick: onEdit,
  };

  if (item.kind === 'call') {
    return (
      <CallView
        row={row}
        item={item}
        info={call}
        width={width}
        x={(lane) => (hasLane(lane) ? x(lane) : null)}
        badge={badge}
        common={common}
        place={place}
        isPointed={pointed}
        isLifted={lift !== null}
        stretch={lift === null ? shiftEnd - shift : 0}
        onToggle={onToggleCall}
        onOpen={onOpenCall}
      />
    );
  }
  if (item.kind === 'group') {
    const left = 12 + depth * 8;
    return (
      <>
        <div className="dd-seq-box" data-frame={frame?.kind} data-pointed={pointed || undefined} data-off={item.off || undefined} data-lifted={lift !== null || undefined} style={{ ...place(y + 6), left, width: width - left * 2, height: row.boxHeight! - 12 + (lift === null ? shiftEnd - shift : 0) }}>
          {frame?.kind === 'loop' && !item.off && <i className="dd-seq-back-line" />}
        </div>
        <div {...common} className="dd-seq-row dd-seq-group" data-off={item.off || undefined} style={{ ...place(y), height, paddingLeft: left + 12, paddingRight: left + 8 }}>
          <span className="dd-seq-grab">
            <GripVertical size={12} />
            {label}
          </span>
          {!inside && (
            <button
              type="button"
              aria-label={item.off ? `${item.label} 다시 넣기` : `${item.label} 빼고 보기`}
              title={item.off ? '다시 넣기' : '빼고 보기'}
              onPointerDown={(event) => event.stopPropagation()}
              onDoubleClick={(event) => event.stopPropagation()}
              onClick={onToggle}
            >
              {item.off ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          )}
        </div>
      </>
    );
  }
  if (item.kind === 'comment') {
    return (
      <div {...common} className="dd-seq-row dd-seq-comment" style={{ ...place(y), height, paddingLeft: LEFT }}>
        <span className="dd-seq-grab">{label}</span>
      </div>
    );
  }

  const from = bend?.x1 ?? x(item.from);
  const to = bend?.x2 ?? x(item.to);
  const self = from === to;
  const line = LINE;
  // 끄는 동안 양 끝이 가까워져도 글이 사라지지 않게 한다
  const wide = Math.max(Math.abs(to - from) - 20, 120);
  const left = self ? from + 44 : (from + to - wide) / 2;
  return (
    <div {...common} className="dd-seq-row" data-bending={bend ? '' : undefined} style={{ ...place(y), height }}>
      <i className="dd-seq-grab" style={{ left: Math.min(from, to), width: self ? 44 : Math.abs(to - from), top: 8, height: height - 12 }} />
      <svg width={width} height={height}>
        <Line from={from} to={to} y={line} />
      </svg>
      <div className="dd-seq-text" data-self={self || undefined} style={{ left, width: self ? LANE - 56 : wide, height: self ? height : 28 }}>
        {label}
        {self && <Name name={item.name} unknown={unknown} />}
      </div>
      {!self && (
        <div className="dd-seq-text dd-seq-under" style={{ left, width: wide, top: line + 5 }}>
          <Name name={item.name} unknown={unknown} />
        </div>
      )}
      {(['from', 'to'] as const).map((end) => (
        <i
          key={end}
          className="dd-seq-end"
          data-end={end}
          title={end === 'from' ? '보내는 곳 : 끌어서 다른 세로줄로' : '받는 곳 : 끌어서 다른 세로줄로'}
          style={{ left: (end === 'from' ? from : to) - 6, top: line - 6 + (self ? (end === 'from' ? -14 : 12) : 0) }}
          onPointerDown={(event) => onMoveEnd(event, item, end, y + line)}
        />
      ))}
    </div>
  );
}

function Name({ name, unknown }: { name: string; unknown: boolean }) {
  if (!name) return null;
  return (
    <code data-unknown={unknown || undefined} title={unknown ? `${name} : 스펙에 없는 이름입니다` : name}>
      {unknown && <TriangleAlert size={11} />}
      {name}
    </code>
  );
}

function Line({ from, to, y }: { from: number; to: number; y: number }) {
  if (from === to) {
    const x = from + 1;
    return (
      <>
        <path d={`M${x} ${y - 14}h30v26h-26`} />
        <path d={`M${x + 8} ${y + 7}l-6 5l6 5`} />
      </>
    );
  }
  const way = to > from ? 1 : -1;
  const tip = to - way * 3;
  return (
    <>
      <path d={`M${from + way * 3} ${y}H${tip}`} />
      <path d={`M${tip - way * 7} ${y - 5}l${way * 7} 5l${-way * 7} 5`} />
    </>
  );
}
