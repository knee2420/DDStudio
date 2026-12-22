import { Extension, type Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { NodeSelection, Plugin } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import './columnDragging.css';

/** 블록 오른쪽 끝에서 이만큼 안에 놓으면 옆에 놓은 것으로 본다 */
const SIDE = 60;
/** 열과 열 사이를 잡을 수 있는 너비. columnDragging.css의 간격과 맞춘다 */
const GAP = 24;
const MIN_WIDTH = 10;

interface Target {
  pos: number;
  node: ProseMirrorNode;
  rect: DOMRect;
}

/** 마우스가 있는 최상위 블록 */
function blockAt(view: EditorView, y: number): Target | null {
  let found: Target | null = null;
  view.state.doc.forEach((node, pos) => {
    const rect = (view.nodeDOM(pos) as HTMLElement | null)?.getBoundingClientRect?.();
    if (rect && y >= rect.top && y <= rect.bottom) found = { pos, node, rect };
  });
  return found;
}

/** 옆에 놓을 수 있는 자리면 그 블록 */
function sideTarget(view: EditorView, event: DragEvent): Target | null {
  const target = blockAt(view, event.clientY);
  if (!target || !view.dragging || event.clientX < target.rect.right - SIDE) return null;
  const { from, to } = view.state.selection;
  // 열 안에 열을 넣지 않고, 자기 옆에도 놓지 않는다
  let nested = target.node.type.name === 'columns';
  view.dragging.slice.content.descendants((node) => void (nested ||= node.type.name === 'columns'));
  return nested || (from <= target.pos && to >= target.pos + target.node.nodeSize) ? null : target;
}

/** 블록을 다른 블록 오른쪽에 끌어 놓으면 열이 되고, 열 사이를 끌면 너비가 바뀐다 */
export const ColumnDragging = Extension.create({
  name: 'columnDragging',
  // 보통 끌어 놓기보다 먼저 본다
  priority: 1000,
  addProseMirrorPlugins() {
    const { editor } = this;
    const line = document.createElement('div');
    line.className = 'dd-drop-side';
    return [
      new Plugin({
        view: () => ({ destroy: () => line.remove() }),
        props: {
          handleDOMEvents: {
            dragover: (view, event) => {
              const target = sideTarget(view, event);
              if (!target) {
                line.remove();
                return false;
              }
              const { right, top, height } = target.rect;
              Object.assign(line.style, { left: `${right}px`, top: `${top}px`, height: `${height}px` });
              document.body.append(line);
              event.preventDefault();
              return true;
            },
            dragleave: () => void line.remove(),
            dragend: () => void line.remove(),
            drop: () => void line.remove(),
            mousedown: (view, event) => editor.isEditable && startResize(editor, event),
          },
          handleDrop: (view, event, slice, moved) => {
            const target = sideTarget(view, event as DragEvent);
            const { column, columns, paragraph } = view.state.schema.nodes;
            if (!target) return false;
            const { tr } = view.state;
            if (moved) tr.deleteSelection();
            const pos = tr.mapping.map(target.pos);
            // 목록의 항목처럼 혼자 설 수 없는 것은 목록째 넣는다
            const dropped = slice.content.firstChild?.type.isInGroup('block') ? slice.content : null;
            const content = dropped ?? view.state.selection.$from.node(1)?.type.create(null, slice.content) ?? paragraph.create();
            tr.replaceWith(pos, pos + target.node.nodeSize, columns.create(null, [column.create(null, target.node), column.create(null, content)]));
            tr.setSelection(NodeSelection.create(tr.doc, pos));
            view.dispatch(tr);
            return true;
          },
        },
      }),
    ];
  },
});

/** 열 사이의 빈 곳을 누르면 너비 조절을 시작한다 */
function startResize(editor: Editor, event: MouseEvent): boolean {
  const row = event.target as HTMLElement;
  if (!row.matches('.dd-columns')) return false;
  const cells = [...row.children] as HTMLElement[];
  const rects = cells.map((cell) => cell.getBoundingClientRect());
  const index = rects.findIndex((rect, i) => event.clientX >= rect.right - 1 && event.clientX <= (rects[i + 1]?.left ?? rect.right + GAP));
  if (index < 0 || index >= cells.length - 1) return false;
  event.preventDefault();

  const total = rects.reduce((sum, rect) => sum + rect.width, 0);
  const widths = rects.map((rect) => (rect.width / total) * 100);
  const resized = (clientX: number) => {
    const pair = widths[index] + widths[index + 1];
    const left = Math.min(pair - MIN_WIDTH, Math.max(MIN_WIDTH, widths[index] + ((clientX - event.clientX) / total) * 100));
    return widths.map((width, i) => Math.round(i === index ? left : i === index + 1 ? pair - left : width));
  };
  const onMove = (move: MouseEvent) => resized(move.clientX).forEach((width, i) => (cells[i].style.flexGrow = String(width)));
  const onUp = (up: MouseEvent) => {
    window.removeEventListener('mousemove', onMove);
    // posAtDOM은 묶음의 안쪽 첫 자리다
    editor.commands.setColumnWidths({ widths: resized(up.clientX), pos: editor.view.posAtDOM(row, 0) - 1 });
  };
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp, { once: true });
  return true;
}
