import { useMemo, useRef, useState, type DragEvent } from 'react';
import type { DropPosition, FlattenedNode, NodeId } from '../core';
import { useOutline } from './context';
import { useActions } from './useActions';

export interface DropTarget {
  id: NodeId;
  position: DropPosition;
}

/** 글자 시작점에서 이만큼 오른쪽이면 하위로 넣는 것으로 본다. */
const INDENT_TRIGGER_PX = 24;
const BEFORE_ZONE = 0.3;

/**
 * 놓을 자리는 마우스 위치로 정한다.
 * 줄의 위쪽 30%는 바로 위, 펼친 부모의 아래쪽은 첫 하위, 글자보다 오른쪽은 하위, 나머지는 바로 아래.
 */
function positionAt(event: DragEvent<HTMLElement>, item: FlattenedNode): DropPosition {
  const rect = event.currentTarget.getBoundingClientRect();
  if ((event.clientY - rect.top) / rect.height < BEFORE_ZONE) return 'before';
  if (item.hasChildren && !item.isFolded) return 'inside-start';
  const text = event.currentTarget.querySelector('[data-row-text]')!.getBoundingClientRect();
  return event.clientX > text.left + INDENT_TRIGGER_PX ? 'inside' : 'after';
}

/** 불릿을 끌어 옮기거나(Alt 면 복제), 밖에서 끌어온 것을 받는다. */
export function useRowDrag(getRows: () => readonly FlattenedNode[]) {
  const { store } = useOutline();
  const actions = useActions();
  const [dragIds, setDragIds] = useState<readonly NodeId[]>([]);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  // 끄는 동안의 이벤트는 다시 그려지기 전에도 온다
  const live = useRef<{ ids: readonly NodeId[]; target: DropTarget | null }>({ ids: [], target: null });

  const handlers = useMemo(() => {
    const aim = (target: DropTarget | null) => {
      const { target: now } = live.current;
      if (now?.id === target?.id && now?.position === target?.position) return;
      live.current.target = target;
      setDropTarget(target);
    };
    const endDrag = () => {
      live.current = { ids: [], target: null };
      setDragIds([]);
      setDropTarget(null);
    };
    return {
      endDrag,
      startDrag(event: DragEvent<HTMLElement>, id: NodeId) {
        const { selectedNodeIds } = store.getState();
        const ids = selectedNodeIds.includes(id) ? selectedNodeIds : [id];
        event.dataTransfer.effectAllowed = 'copyMove';
        actions.writeDrag([...ids], getRows().find((row) => row.id === id)?.node.text ?? '', event.dataTransfer);
        const row = event.currentTarget.closest('[data-row-id]');
        if (row) event.dataTransfer.setDragImage(row, 40, 14);
        live.current.ids = ids;
        setDragIds(ids);
      },
      dragOver(event: DragEvent<HTMLElement>, id: NodeId) {
        const { ids } = live.current;
        if (ids.length === 0) {
          if (!actions.acceptsDrop(event.dataTransfer)) return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = 'copy';
          aim({ id, position: 'inside' });
          return;
        }
        const item = getRows().find((row) => row.id === id);
        // 자기 자신이나 자기 하위에는 놓을 수 없다
        if (!item || item.path.some((parent) => ids.includes(parent))) return aim(null);
        event.preventDefault();
        event.dataTransfer.dropEffect = event.altKey ? 'copy' : 'move';
        aim({ id, position: positionAt(event, item) });
      },
      drop(event: DragEvent<HTMLElement>, id: NodeId) {
        const { ids, target } = live.current;
        if (ids.length === 0 && !actions.acceptsDrop(event.dataTransfer)) return;
        event.preventDefault();
        event.stopPropagation();
        if (ids.length === 0) actions.dropOn(id, event.dataTransfer);
        else if (target && event.altKey) store.getState().duplicateNodesTo([...ids], target.id, target.position);
        else if (target) store.getState().moveNodes([...ids], target.id, target.position);
        endDrag();
      },
      leave: () => {
        if (live.current.ids.length === 0) aim(null);
      },
    };
  }, [store, actions, getRows]);

  return { dragIds, dropTarget, handlers };
}
