import { Check, ChevronRight, LayoutGrid, MoreHorizontal } from 'lucide-react';
import { memo, type DragEvent, type MouseEvent, type ReactNode } from 'react';
import { isFullyExpanded, type DropPosition, type FlattenedNode, type NodeId } from '../core';
import { useEditorState, useOutline } from './context';
import { FileBlock } from './FileBlock';
import { OutlineInput } from './OutlineInput';
import { OutlineNote } from './OutlineNote';

/** 트리가 모든 줄에 똑같이 내려주는 것. 늘 같은 객체라서 줄이 다시 그려지지 않는다. */
export interface RowHandlers {
  getRows: () => readonly FlattenedNode[];
  openMenu: (nodeId: NodeId, x: number, y: number) => void;
  startDrag: (event: DragEvent<HTMLElement>, nodeId: NodeId) => void;
  dragOver: (event: DragEvent<HTMLElement>, nodeId: NodeId) => void;
  drop: (event: DragEvent<HTMLElement>, nodeId: NodeId) => void;
  endDrag: () => void;
}

interface OutlineRowProps {
  item: FlattenedNode;
  isSelected: boolean;
  isMenuOpen?: boolean;
  isDragging: boolean;
  dropPosition: DropPosition | null;
  handlers: RowHandlers;
  /** 읽기만 하는 줄의 글과 노트. 있으면 고치는 칸과 단추가 모두 멈춘다 */
  shown?: { text: ReactNode; note?: ReactNode; isNoteOpen?: boolean };
}

export const INDENT_PX = 24;

export const OutlineRow = memo(
  function OutlineRow({ item, isSelected, isMenuOpen = false, isDragging, dropPosition, handlers, shown }: OutlineRowProps) {
    const { t } = useOutline();
    const isNoteEditing = useEditorState((s) => s.noteEditingNodeId === item.id);
    const { id, node, depth } = item;
    const nodeType = node.nodeType ?? 'bullet';

    return (
      <div
        className="dd-outline-row"
        style={{ paddingLeft: depth * INDENT_PX }}
        data-row-id={id}
        data-type={nodeType}
        data-done={node.isCompleted || undefined}
        data-dimmed={item.isAncestorCompleted || undefined}
        data-selected={isSelected || undefined}
        data-menu-open={isMenuOpen || undefined}
        data-dragging={isDragging || undefined}
        onDragOver={(event) => handlers.dragOver(event, id)}
        onDrop={(event) => handlers.drop(event, id)}
      >
        {dropPosition && <DropLine position={dropPosition} depth={depth} />}
        {depth > 0 && <div className="dd-outline-guides" style={{ width: depth * INDENT_PX }} aria-hidden />}
        <RowControls item={item} handlers={handlers} isStill={shown !== undefined} />
        <div className="dd-outline-body" data-row-text>
          {nodeType === 'divider' ? (
            <hr />
          ) : (
            <>
              <div className="dd-outline-line">
                {shown ? <div className="dd-outline-text">{shown.text}</div> : <OutlineInput item={item} getRows={handlers.getRows} />}
                {node.viewMode === 'board' && (
                  <span className="dd-outline-chip" title={t('boardHint')}>
                    <LayoutGrid size={12} aria-hidden /> {t('viewBoard')}
                  </span>
                )}
              </div>
              {node.file && <FileBlock nodeId={id} file={node.file} readOnly={shown !== undefined} />}
              {shown?.note && <div className="dd-outline-note" data-editing={shown.isNoteOpen || undefined}>{shown.note}</div>}
              {!shown && (node.note || isNoteEditing) && <OutlineNote item={item} getRows={handlers.getRows} />}
            </>
          )}
        </div>
      </div>
    );
  },
  // 불릿 하나를 고쳐도 줄 목록은 통째로 새로 만들어진다. 보이는 것이 같으면 그대로 둔다
  (before, after) =>
    before.item.node === after.item.node &&
    before.item.depth === after.item.depth &&
    before.item.isAncestorCompleted === after.item.isAncestorCompleted &&
    before.isSelected === after.isSelected &&
    before.isMenuOpen === after.isMenuOpen &&
    before.isDragging === after.isDragging &&
    before.dropPosition === after.dropPosition &&
    before.handlers === after.handlers &&
    before.shown === after.shown
);

/** 끌고 있는 불릿을 놓으면 들어갈 자리 */
function DropLine({ position, depth }: { position: DropPosition; depth: number }) {
  const isInside = position === 'inside' || position === 'inside-start';
  return <div className="dd-outline-drop" data-position={position} style={{ left: (depth + (isInside ? 1 : 0)) * INDENT_PX + 36 }} aria-hidden />;
}

/** 줄 왼쪽: 메뉴, 접기, 불릿 점, 할 일이면 체크 상자 */
function RowControls({ item, handlers, isStill }: { item: FlattenedNode; handlers: RowHandlers; isStill: boolean }) {
  const { store, t } = useOutline();
  const { id, node, hasChildren, isFolded } = item;
  const isChoice = node.nodeType === 'choice';
  const foldLabel = t(isFolded ? 'unfold' : 'fold');
  const doneLabel = t(isChoice ? (node.isCompleted ? 'unchoose' : 'choose') : node.isCompleted ? 'uncomplete' : 'complete');
  const act = (event: MouseEvent, action: () => void) => {
    event.stopPropagation();
    action();
  };

  return (
    <div className="dd-outline-controls" data-row-control inert={isStill}>
      <button
        type="button"
        tabIndex={-1}
        className="dd-outline-icon"
        data-reveal
        title={t('menu')}
        aria-label={t('menu')}
        aria-haspopup="menu"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          act(event, () => handlers.openMenu(id, rect.left, rect.top));
        }}
      >
        <MoreHorizontal size={14} />
      </button>
      {hasChildren ? (
        <button
          type="button"
          tabIndex={-1}
          className="dd-outline-icon dd-outline-fold"
          data-reveal
          title={foldLabel}
          aria-label={foldLabel}
          aria-expanded={!isFolded}
          onClick={(event) => act(event, () => store.getState().toggleFold(id))}
          onDoubleClick={(event) => act(event, () => store.getState().setFoldDeep(id, isFullyExpanded(node)))}
        >
          <ChevronRight size={14} />
        </button>
      ) : (
        <span className="dd-outline-icon" aria-hidden />
      )}
      <button
        type="button"
        tabIndex={-1}
        className="dd-outline-dot"
        draggable
        title={t(isChoice ? 'choiceDot' : 'zoomIn')}
        aria-label={isChoice ? doneLabel : t('zoomIn')}
        aria-pressed={isChoice ? !!node.isCompleted : undefined}
        data-choice={isChoice || undefined}
        data-children={hasChildren || undefined}
        data-folded={(hasChildren && isFolded) || undefined}
        onDragStart={(event) => handlers.startDrag(event, id)}
        onDragEnd={handlers.endDrag}
        onClick={(event) =>
          act(event, () => {
            if (isChoice && !(event.ctrlKey || event.metaKey)) store.getState().toggleCompleted(id);
            else store.getState().setZoom(id);
          })
        }
        onContextMenu={(event) => {
          event.preventDefault();
          act(event, () => handlers.openMenu(id, event.clientX, event.clientY));
        }}
      >
        <span>{isChoice && <Check size={10} strokeWidth={3} />}</span>
      </button>
      {node.nodeType === 'todo' && (
        <button
          type="button"
          tabIndex={-1}
          className="dd-outline-check"
          role="checkbox"
          aria-checked={!!node.isCompleted}
          aria-label={doneLabel}
          title={doneLabel}
          onClick={(event) => act(event, () => store.getState().toggleCompleted(id))}
        >
          <Check size={12} />
        </button>
      )}
    </div>
  );
}
