import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Plus } from 'lucide-react';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flattenTree, type NodeId } from '../core';
import { useEditorState, useOutline, useRoots } from './context';
import { MoveDialog } from './MoveDialog';
import { OutlineMenu } from './OutlineMenu';
import { OutlineRow, type RowHandlers } from './OutlineRow';
import { SelectionBar } from './SelectionBar';
import { useActions } from './useActions';
import { useRowDrag } from './useRowDrag';
import { useRowSelection } from './useRowSelection';

interface MenuState {
  nodeId: NodeId;
  ids: NodeId[];
  x: number;
  y: number;
}

/** 불릿 보기. 보이는 줄만 그린다. */
export function OutlineTree() {
  const { store, t } = useOutline();
  const actions = useActions();
  const roots = useRoots();
  const zoomedId = useEditorState((s) => s.activeRootId);
  const focusedId = useEditorState((s) => s.focusedNodeId);
  const selectedIds = useEditorState((s) => s.selectedNodeIds);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [movingIds, setMovingIds] = useState<NodeId[] | null>(null);

  const rows = useMemo(() => flattenTree(roots, zoomedId), [roots, zoomedId]);
  const latest = useRef(rows);
  latest.current = rows;
  // 구분선에는 글자가 없으므로 키보드로 오갈 때 건너뛴다
  const getAllRows = useCallback(() => latest.current, []);
  const getRows = useCallback(() => latest.current.filter((row) => row.node.nodeType !== 'divider'), []);

  const scroller = useRef<HTMLDivElement>(null);
  const tree = useRef<HTMLDivElement>(null);
  const drag = useRowDrag(getAllRows);
  const selection = useRowSelection(scroller, tree, getAllRows);

  const openMenu = useCallback(
    (nodeId: NodeId, x: number, y: number) => {
      const { selectedNodeIds } = store.getState();
      setMenu({ nodeId, ids: selectedNodeIds.includes(nodeId) ? selectedNodeIds : [nodeId], x, y });
    },
    [store]
  );
  const handlers = useMemo<RowHandlers>(() => ({ ...drag.handlers, getRows, openMenu }), [drag.handlers, getRows, openMenu]);

  // 쓰고 있는 줄과 끌고 있는 줄은 화면 밖으로 나가도 남긴다. 사라지면 초점과 끌기가 끊긴다
  const draggedId = drag.dragIds[0];
  const kept = useMemo(
    () => rows.flatMap((row, index) => (row.id === focusedId || row.id === draggedId ? [index] : [])),
    [rows, focusedId, draggedId]
  );
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    getItemKey: (index) => rows[index].id,
    estimateSize: () => 28,
    overscan: 10,
    rangeExtractor: useCallback((range: Range) => [...new Set([...defaultRangeExtractor(range), ...kept])].sort((a, b) => a - b), [kept]),
  });

  // 안으로 들어가면 맨 위부터, 밖으로 나오면 들어갔던 불릿이 보이게 한다
  const shownZoom = useRef(zoomedId);
  useLayoutEffect(() => {
    if (shownZoom.current === zoomedId) return;
    const cameFrom = latest.current.findIndex((row) => row.id === shownZoom.current);
    shownZoom.current = zoomedId;
    if (cameFrom >= 0) virtual.scrollToIndex(cameFrom, { align: 'center' });
    else virtual.scrollToOffset(0);
  }, [zoomedId, virtual]);

  const closeMenu = () => {
    setMenu(null);
    const state = store.getState();
    if (state.noteEditingNodeId) return;
    if (state.focusedNodeId) state.setFocus(state.focusedNodeId, state.targetCaretOffset ?? undefined);
    else tree.current?.focus({ preventScroll: true });
  };

  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const dragged = useMemo(() => new Set(drag.dragIds), [drag.dragIds]);
  // 메뉴가 열린 사이에 사라진 불릿이면 메뉴도 띄우지 않는다
  const menuItem = menu && rows.find((row) => row.id === menu.nodeId);

  return (
    <div
      ref={scroller}
      className="dd-outline-scroll"
      onDragOver={(event) => {
        if (!actions.acceptsDrop(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        drag.handlers.leave();
      }}
      onDragLeave={drag.handlers.leave}
      onDrop={(event) => {
        if (!actions.acceptsDrop(event.dataTransfer)) return;
        event.preventDefault();
        actions.dropOn(null, event.dataTransfer);
      }}
    >
      <div ref={tree} className="dd-outline-tree" role="group" aria-label={t('outline')} tabIndex={-1} {...selection}>
        {rows.length === 0 && <p className="dd-outline-empty">{t('empty')}</p>}
        <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
          {virtual.getVirtualItems().map(({ index, start, key }) => {
            const item = rows[index];
            return (
              <div key={key} data-index={index} ref={virtual.measureElement} className="dd-outline-slot" style={{ transform: `translateY(${start}px)` }}>
                <OutlineRow
                  item={item}
                  isSelected={selected.has(item.id)}
                  isMenuOpen={menu !== null && menu.ids.includes(item.id)}
                  isDragging={dragged.size > 0 && item.path.some((id) => dragged.has(id))}
                  dropPosition={drag.dropTarget?.id === item.id ? drag.dropTarget.position : null}
                  handlers={handlers}
                />
              </div>
            );
          })}
        </div>
        <Pressable className="dd-outline-icon dd-outline-add" data-row-control title={t('addBullet')} aria-label={t('addBullet')} onClick={() => store.getState().addBulletAtEnd()}>
          <Plus size={16} />
        </Pressable>
        {selectedIds.length > 0 && <SelectionBar ids={selectedIds} onMove={setMovingIds} />}
      </div>
      {menu && menuItem && <OutlineMenu item={menuItem} ids={menu.ids} x={menu.x} y={menu.y} onMove={setMovingIds} onClose={closeMenu} />}
      {movingIds && <MoveDialog ids={movingIds} onClose={() => setMovingIds(null)} />}
    </div>
  );
}
