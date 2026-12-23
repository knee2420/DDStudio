import { useRef, useState, type DragEvent } from 'react';
import type { DropPosition, NodeId } from '../core';
import { useOutline } from './context';

type Kind = 'card' | 'column';

interface Drag {
  kind?: Kind;
  id?: NodeId;
  target?: { id: NodeId; position: DropPosition };
}

/** 카드는 다른 카드의 위아래나 칸의 빈 곳에, 칸은 다른 칸의 좌우에 놓는다. */
export function useBoardDrag() {
  const { store } = useOutline();
  // 놓는 순간에는 화면이 아직 다시 그려지지 않았을 수 있어, 판단은 ref 로 하고 보이는 것만 state 로 둔다
  const live = useRef<Drag>({});
  const [shown, setShown] = useState<Drag>({});

  const update = (drag: Drag) => {
    live.current = drag;
    setShown(drag);
  };
  const aim = (event: DragEvent, id: NodeId, position: DropPosition) => {
    event.preventDefault();
    event.stopPropagation();
    const { target } = live.current;
    if (target?.id !== id || target.position !== position) update({ ...live.current, target: { id, position } });
  };

  return {
    isDragging: (id: NodeId) => shown.id === id,
    dropPosition: (id: NodeId) => (shown.target?.id === id ? shown.target.position : undefined),
    /** 잡고 끄는 손잡이 */
    handle: (kind: Kind, id: NodeId) => ({
      draggable: true,
      onDragStart: (event: DragEvent) => {
        event.stopPropagation();
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', id);
        update({ kind, id });
      },
      onDragEnd: () => update({}),
    }),
    overCard: (event: DragEvent<HTMLElement>, id: NodeId) => {
      if (live.current.kind !== 'card' || live.current.id === id) return;
      const rect = event.currentTarget.getBoundingClientRect();
      aim(event, id, event.clientY < rect.top + rect.height / 2 ? 'before' : 'after');
    },
    overColumn: (event: DragEvent<HTMLElement>, id: NodeId) => {
      const { kind, id: dragged } = live.current;
      if (kind === 'card') return aim(event, id, 'inside');
      if (kind !== 'column' || dragged === id) return;
      const rect = event.currentTarget.getBoundingClientRect();
      aim(event, id, event.clientX < rect.left + rect.width / 2 ? 'before' : 'after');
    },
    drop: (event: DragEvent) => {
      const { id, target } = live.current;
      if (!id) return;
      event.preventDefault();
      event.stopPropagation();
      if (target) store.getState().moveNodes([id], target.id, target.position);
      update({});
    },
  };
}

export type BoardDrag = ReturnType<typeof useBoardDrag>;
