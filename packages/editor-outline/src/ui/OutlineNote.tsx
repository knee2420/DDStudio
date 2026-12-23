import { useLayoutEffect, useRef, type FocusEvent, type KeyboardEvent } from 'react';
import { getNextFocusId, type FlattenedNode } from '../core';
import { useEditorState, useOutline } from './context';
import { caretOffsetIn, placeCaret } from './dom';
import { handleHistoryKey } from './rowKeys';

interface OutlineNoteProps {
  item: FlattenedNode;
  getRows: () => readonly FlattenedNode[];
}

/** 불릿 아래의 부연 설명. 평소에는 한 줄만 보이고, 비운 채 떠나면 사라진다. */
export function OutlineNote({ item, getRows }: OutlineNoteProps) {
  const { store, t } = useOutline();
  const ref = useRef<HTMLDivElement>(null);
  const isEditing = useEditorState((s) => s.noteEditingNodeId === item.id);
  const { id } = item;
  const note = item.node.note ?? '';

  useLayoutEffect(() => {
    const element = ref.current!;
    if (element.textContent === note) return;
    element.textContent = note;
    if (document.activeElement === element) placeCaret(element, note.length);
  }, [note]);

  useLayoutEffect(() => {
    const element = ref.current!;
    if (!isEditing || document.activeElement === element) return;
    element.focus();
    placeCaret(element, element.textContent?.length ?? 0);
  }, [isEditing]);

  const leaveTo = (nodeId: string, caret: number) => {
    store.getState().endNoteEdit();
    store.getState().setFocus(nodeId, caret);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (handleHistoryKey(event, store)) return;
    const { key, shiftKey } = event;
    const state = store.getState();
    const text = event.currentTarget.textContent ?? '';
    const caret = caretOffsetIn(event.currentTarget);
    const backToBullet = () => {
      event.preventDefault();
      leaveTo(id, item.node.text.length);
    };

    if (key === 'Escape' || (key === 'Enter' && shiftKey)) backToBullet();
    else if (key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      state.toggleCompleted(id);
    } else if (key === 'Enter' && text.trim() === '') {
      event.preventDefault();
      state.batch(() => {
        state.setNote(id, '');
        state.endNoteEdit();
        state.insertAfter(id, '');
      });
    } else if (key === 'ArrowUp' && !shiftKey && caret === 0) backToBullet();
    else if (key === 'ArrowDown' && !shiftKey && caret === text.length) {
      const next = getNextFocusId(getRows() as FlattenedNode[], id, 'down');
      if (!next) return;
      event.preventDefault();
      leaveTo(next, 0);
    } else if (key === 'Backspace' && text === '') {
      state.setNote(id, '');
      backToBullet();
    }
  };

  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (document.activeElement === event.currentTarget) return;
    const state = store.getState();
    if (event.currentTarget.textContent?.trim() === '' && note) state.setNote(id, '');
    if (state.noteEditingNodeId === id) state.endNoteEdit();
  };

  return (
    <div
      ref={ref}
      className="dd-outline-note"
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-label={t('note')}
      aria-multiline
      data-editing={isEditing || undefined}
      data-placeholder={t('notePlaceholder')}
      onInput={(event) => store.getState().setNote(id, event.currentTarget.textContent ?? '')}
      onKeyDown={handleKeyDown}
      onFocus={() => store.getState().startNoteEdit(id)}
      onBlur={handleBlur}
    />
  );
}
