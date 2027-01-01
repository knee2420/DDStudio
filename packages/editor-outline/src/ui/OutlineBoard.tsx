import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Textarea } from 'design-kit/core/inputs/textarea';
import { ChevronRight, LayoutGrid, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState, type PointerEvent } from 'react';
import { toBoardViewModel, type BoardColumn, type NodeId, type OutlineNode } from '../core';
import { useEditorState, useOutline, useRoots } from './context';
import { handleHistoryKey } from './rowKeys';
import { useActions } from './useActions';
import { useBoardDrag, type BoardDrag } from './useBoardDrag';

const WIDTH = { initial: 288, min: 200, max: 640 };

/** 지금 위치의 불릿을 칸으로, 그 하위를 카드로 보인다. 저장되는 것은 같은 불릿이다. */
export function OutlineBoard() {
  const { store, t } = useOutline();
  const roots = useRoots();
  const zoomedId = useEditorState((s) => s.activeRootId);
  const { columns } = useMemo(() => toBoardViewModel(roots, zoomedId), [roots, zoomedId]);
  const drag = useBoardDrag();
  const addColumn = () =>
    store.getState().batch((state) => {
      const id = state.addBulletAtEnd();
      if (id) state.updateText(id, t('newColumn'));
    });

  if (columns.length === 0) {
    return (
      <div className="dd-outline-board-empty">
        <LayoutGrid size={24} aria-hidden />
        <strong>{t('boardEmpty')}</strong>
        <p>{t('boardEmptyHint')}</p>
        <Button variant="primary" size="sm" onClick={addColumn}><Plus size={14} /> {t('addColumn')}</Button>
      </div>
    );
  }
  return (
    <div className="dd-outline-board" role="group" aria-label={t('viewBoard')}>
      {columns.map((column) => <Column key={column.id} column={column} drag={drag} />)}
      <Button variant="outline" size="sm" onClick={addColumn}><Plus size={14} /> {t('addColumn')}</Button>
    </div>
  );
}

function Column({ column: { id, columnNode, cards }, drag }: { column: BoardColumn; drag: BoardDrag }) {
  const { store, t } = useOutline();
  const actions = useActions();
  // 칸 폭은 보기 설정일 뿐이라 파일에 적지 않는다
  const [width, setWidth] = useState(WIDTH.initial);

  const resize = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const handle = event.currentTarget;
    const startX = event.clientX - width;
    handle.setPointerCapture(event.pointerId);
    handle.onpointermove = (move) => setWidth(Math.max(WIDTH.min, Math.min(WIDTH.max, move.clientX - startX)));
    handle.onpointerup = handle.onpointercancel = () => void (handle.onpointermove = null);
  };

  return (
    <section
      className="dd-outline-column"
      style={{ width }}
      aria-label={columnNode.text || t('untitled')}
      data-dragging={drag.isDragging(id) || undefined}
      data-drop={drag.dropPosition(id)}
      onDragOver={(event) => drag.overColumn(event, id)}
      onDrop={drag.drop}
    >
      <div className="dd-outline-column-head">
        <Pressable className="dd-outline-dot" data-children title={t('columnMove')} aria-label={t('columnMove')} {...drag.handle('column', id)} onClick={() => store.getState().setZoom(id)}><span /></Pressable>
        <Input variant="plain" value={columnNode.text} placeholder={t('columnTitle')} aria-label={t('columnTitle')} onKeyDown={(event) => handleHistoryKey(event, store)} onChange={(event) => store.getState().updateText(id, event.target.value)} />
        <small>{cards.length}</small>
        <Pressable className="dd-outline-icon" title={t('columnDelete')} aria-label={t('columnDelete')} onClick={() => void actions.remove([id])}><Trash2 size={14} /></Pressable>
      </div>
      <div className="dd-outline-cards">
        {cards.map((card) => <Card key={card.id} card={card} drag={drag} />)}
        {cards.length === 0 && <p>{t('noCards')}</p>}
      </div>
      <Button variant="ghost" size="sm" onClick={() => store.getState().appendChild(id, '')}><Plus size={14} /> {t('addCard')}</Button>
      <div className="dd-outline-resize" title={t('columnResize')} onPointerDown={resize} />
    </section>
  );
}

function Card({ card, drag }: { card: OutlineNode; drag: BoardDrag }) {
  const { store, t } = useOutline();
  const actions = useActions();
  const { id } = card;
  return (
    <article
      className="dd-outline-card"
      data-done={(card.isCompleted && card.nodeType !== 'choice') || undefined}
      data-dragging={drag.isDragging(id) || undefined}
      data-drop={drag.dropPosition(id)}
      onDragOver={(event) => drag.overCard(event, id)}
      onDrop={drag.drop}
    >
      <div className="dd-outline-card-line">
        <Pressable className="dd-outline-dot" title={t('cardMove')} aria-label={t('cardMove')} {...drag.handle('card', id)} onClick={() => store.getState().setZoom(id)}><span /></Pressable>
        <CardText id={id} text={card.text} />
        <Pressable className="dd-outline-icon" data-reveal title={t('addChild')} aria-label={t('addChild')} onClick={() => store.getState().appendChild(id, '')}><Plus size={14} /></Pressable>
        <Pressable className="dd-outline-icon" data-reveal title={t('cardDelete')} aria-label={t('cardDelete')} onClick={() => void actions.remove([id])}><Trash2 size={13} /></Pressable>
      </div>
      {card.children.map((child) => <SubBullet key={child.id} node={child} depth={0} />)}
    </article>
  );
}

function SubBullet({ node, depth }: { node: OutlineNode; depth: number }) {
  const { store, t } = useOutline();
  const actions = useActions();
  const { id, children, isFolded } = node;
  const foldLabel = t(isFolded ? 'unfold' : 'fold');
  return (
    <>
      <div className="dd-outline-card-line" data-sub style={{ paddingLeft: depth * 14 }}>
        {children.length > 0 ? (
          <Pressable className="dd-outline-icon dd-outline-fold" aria-expanded={!isFolded} title={foldLabel} aria-label={foldLabel} onClick={() => store.getState().toggleFold(id)}><ChevronRight size={12} /></Pressable>
        ) : (
          <Pressable className="dd-outline-dot" title={t('zoomIn')} aria-label={t('zoomIn')} onClick={() => store.getState().setZoom(id)}><span /></Pressable>
        )}
        <CardText id={id} text={node.text} />
        <Pressable className="dd-outline-icon" data-reveal title={t('addChild')} aria-label={t('addChild')} onClick={() => store.getState().appendChild(id, '')}><Plus size={12} /></Pressable>
        <Pressable className="dd-outline-icon" data-reveal title={t('delete')} aria-label={t('delete')} onClick={() => void actions.remove([id])}><Trash2 size={12} /></Pressable>
      </div>
      {!isFolded && children.map((child) => <SubBullet key={child.id} node={child} depth={depth + 1} />)}
    </>
  );
}

/** 불릿은 한 줄 글이므로 줄바꿈은 빈칸으로 받는다. */
function CardText({ id, text }: { id: NodeId; text: string }) {
  const { store, t } = useOutline();
  const isNew = useEditorState((s) => s.focusedNodeId === id);
  return (
    <Textarea variant="plain"
      rows={1}
      value={text}
      placeholder={t('cardText')}
      aria-label={t('cardText')}
      ref={(element) => {
        if (isNew && element && document.activeElement !== element) element.focus();
      }}
      onFocus={() => !isNew && store.getState().setFocus(id)}
      onBlur={() => store.getState().focusedNodeId === id && store.getState().setFocus(null)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || handleHistoryKey(event, store)) return;
        if (event.key === 'Enter') event.preventDefault();
      }}
      onChange={(event) => store.getState().updateText(id, event.target.value.replace(/\s*\n\s*/g, ' '))}
    />
  );
}
