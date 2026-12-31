import { useEffect, useRef, type ClipboardEvent, type FocusEvent, type KeyboardEvent, type MouseEvent, type RefObject } from 'react';
import { getNextFocusId, type FlattenedNode, type NodeId } from '../core';
import { useEditorState, useOutline } from './context';
import { isOverlay, isTextField, rowIdOf } from './dom';
import { useActions } from './useActions';

const MARQUEE_THRESHOLD = 4;

/**
 * 여러 불릿 고르기.
 * - 한 줄 안에서 끌면 글자가 골라지고, 다른 줄로 넘어가거나 여백에서 끌면 마퀴 사각형과 함께 불릿을 고른다.
 * - 고른 동안에는 트리 상자가 초점을 가지므로 키와 클립보드가 이 편집기에만 온다.
 */
export function useRowSelection(
  scroller: RefObject<HTMLDivElement | null>,
  tree: RefObject<HTMLDivElement | null>,
  getRows: () => readonly FlattenedNode[]
) {
  const { store, host } = useOutline();
  const actions = useActions();
  const hasSelection = useEditorState((s) => s.selectedNodeIds.length > 0);
  const anchor = useRef<NodeId | null>(null);

  useEffect(() => {
    if (hasSelection) tree.current?.focus({ preventScroll: true });
  }, [hasSelection, tree]);

  const selectRange = (from: NodeId, to: NodeId) => {
    const ids = getRows().map((row) => row.id);
    const [a, b] = [ids.indexOf(from), ids.indexOf(to)].sort((x, y) => x - y);
    if (a >= 0) store.getState().selectNodes(ids.slice(a, b + 1));
  };

  useEffect(() => {
    const scrollerEl = scroller.current;
    const treeEl = tree.current;
    if (!scrollerEl || !treeEl) return;

    let marqueeEl: HTMLDivElement | null = null;
    const removeMarquee = () => {
      marqueeEl?.remove();
      marqueeEl = null;
    };

    const onMouseDown = (event: globalThis.MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target || event.button !== 0 || target.closest('[data-row-control], .dd-outline-selection, .dd-outline-add')) return;
      const rowId = rowIdOf(target);
      if (event.shiftKey && anchor.current && rowId) {
        event.preventDefault();
        selectRange(anchor.current, rowId);
        return;
      }

      store.getState().clearSelection();
      anchor.current = rowId;

      const startX = event.clientX;
      const startY = event.clientY;
      let selecting = false;

      if (!rowId) event.preventDefault();

      const updateMarquee = (clientX: number, clientY: number) => {
        if (!marqueeEl) {
          marqueeEl = document.createElement('div');
          marqueeEl.className = 'dd-outline-marquee';
          document.body.appendChild(marqueeEl);
        }
        const left = Math.min(startX, clientX);
        const top = Math.min(startY, clientY);
        const right = Math.max(startX, clientX);
        const bottom = Math.max(startY, clientY);
        marqueeEl.style.left = `${left}px`;
        marqueeEl.style.top = `${top}px`;
        marqueeEl.style.width = `${right - left}px`;
        marqueeEl.style.height = `${bottom - top}px`;
        return { left, top, right, bottom };
      };

      const rowsInMarquee = (top: number, bottom: number): NodeId[] => {
        const hit: NodeId[] = [];
        for (const el of treeEl.querySelectorAll<HTMLElement>('[data-row-id]')) {
          const id = el.dataset.rowId;
          if (!id) continue;
          const rect = el.getBoundingClientRect();
          if (rect.bottom >= top && rect.top <= bottom) hit.push(id);
        }
        return hit;
      };

      const move = (e: globalThis.MouseEvent) => {
        if ((e.buttons & 1) === 0) {
          up();
          return;
        }
        const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
        if (!rowId) {
          if (!selecting && dist < MARQUEE_THRESHOLD) return;
          selecting = true;
          e.preventDefault();
          window.getSelection()?.removeAllRanges();
          const box = updateMarquee(e.clientX, e.clientY);
          const hits = rowsInMarquee(box.top, box.bottom);
          if (hits.length > 0) store.getState().selectNodes(hits);
          else store.getState().clearSelection();
          return;
        }

        const under = document.elementFromPoint(e.clientX, e.clientY);
        const current = rowIdOf(under);
        if (!current || !treeEl.contains(under)) return;
        if (!selecting && current === rowId) return;
        selecting = true;
        e.preventDefault();
        window.getSelection()?.removeAllRanges();
        updateMarquee(e.clientX, e.clientY);
        selectRange(rowId, current);
      };

      const up = () => {
        removeMarquee();
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', up);
        window.removeEventListener('blur', up);
      };

      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
      window.addEventListener('blur', up);
    };

    scrollerEl.addEventListener('mousedown', onMouseDown);
    return () => {
      removeMarquee();
      scrollerEl.removeEventListener('mousedown', onMouseDown);
    };
  }, [scroller, tree, store, getRows]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const state = store.getState();
    const ids = state.selectedNodeIds;
    if (ids.length === 0 || isTextField(event.target)) return;
    const { key, shiftKey, altKey } = event;
    const command = event.ctrlKey || event.metaKey;
    const rows = getRows() as FlattenedNode[];

    if (key === 'Escape') state.clearSelection();
    else if (key === 'Tab') {
      if (shiftKey) state.outdentNodes(ids);
      else state.indentNodes(ids);
    } else if (key === 'Enter' && command) state.setNodesCompleted(ids);
    else if (key === 'Delete' || key === 'Backspace') {
      const previous = getNextFocusId(rows, ids[0], 'up');
      state.deleteNodes(ids);
      if (previous) state.setFocus(previous, 0);
    } else if (command && key.toLowerCase() === 'a') state.selectNodes(rows.map((row) => row.id));
    else if (key === 'ArrowUp' || key === 'ArrowDown') {
      const direction = key === 'ArrowUp' ? 'up' : 'down';
      if (altKey) state.moveNodesStep(ids, direction);
      else if (shiftKey) {
        const edge = ids[0] === anchor.current ? ids[ids.length - 1] : ids[0];
        const next = getNextFocusId(rows, edge, direction);
        if (next) selectRange(anchor.current ?? ids[0], next);
      } else {
        const edge = direction === 'up' ? ids[0] : ids[ids.length - 1];
        state.setFocus(getNextFocusId(rows, edge, direction) ?? edge, 0);
      }
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const onCopy = (event: ClipboardEvent) => {
    const ids = store.getState().selectedNodeIds;
    if (ids.length === 0 || isTextField(event.target)) return;
    event.preventDefault();
    actions.writeClipboard(ids, event.clipboardData);
    if (event.type !== 'cut') return;
    const previous = getNextFocusId(getRows() as FlattenedNode[], ids[0], 'up');
    store.getState().deleteNodes(ids);
    if (previous) store.getState().setFocus(previous, 0);
  };

  const onPaste = (event: ClipboardEvent) => {
    const ids = store.getState().selectedNodeIds;
    if (ids.length === 0 || isTextField(event.target)) return;
    event.preventDefault();
    if (actions.pasteFiles(ids[0], event.clipboardData)) return;
    const nodes = actions.readNodes(event.clipboardData);
    if (nodes.length > 0) store.getState().replaceNodes(ids, nodes);
  };

  const onBlur = (event: FocusEvent<HTMLElement>) => {
    // 확인 창이 뜨면 뒤의 화면이 잠기면서 갈 곳 없이 초점만 빠진다. 다른 칸으로 옮겨 간 것이 분명할 때만 푼다
    const next = event.relatedTarget;
    if (next === null || isOverlay(next) || host.shouldKeepSelection?.(next) || event.currentTarget.contains(next)) return;
    store.getState().clearSelection();
  };

  const onMouseDownNoop = (_event: MouseEvent<HTMLElement>) => undefined;
  return { onMouseDown: onMouseDownNoop, onKeyDown, onCopy, onCut: onCopy, onPaste, onBlur };
}
