import type { KeyboardEvent } from 'react';
import { getNextFocusId, mergeTextAtCaret, splitTextAtCaret, type FlattenedNode, type NodeId } from '../core';
import type { OutlineEditorStore } from '../session';
import { caretOffsetIn } from './dom';
import type { useActions } from './useActions';

interface RowKeyContext {
  store: OutlineEditorStore;
  actions: ReturnType<typeof useActions>;
  /** 키보드로 오갈 수 있는 줄 (구분선은 빠져 있다) */
  rows: readonly FlattenedNode[];
}

/** 되돌리기·다시 하기 단축키면 하고 true 를 돌려준다. */
export function handleHistoryKey(event: KeyboardEvent, store: OutlineEditorStore): boolean {
  if (!(event.ctrlKey || event.metaKey)) return false;
  const key = event.key.toLowerCase();
  if (key !== 'z' && key !== 'y') return false;
  event.preventDefault();
  if (key === 'y' || event.shiftKey) store.getState().redo();
  else store.getState().undo();
  return true;
}

/** 불릿 글자를 편집하는 동안의 키 */
export function handleRowKey(event: KeyboardEvent<HTMLDivElement>, nodeId: NodeId, { store, actions, rows }: RowKeyContext): void {
  // 한글 조합 중의 키는 글자를 확정하는 데 쓰인다
  if (event.nativeEvent.isComposing) return;
  if (handleHistoryKey(event, store)) return;

  const state = store.getState();
  const text = event.currentTarget.textContent ?? '';
  const caret = caretOffsetIn(event.currentTarget);
  const { key, shiftKey, altKey } = event;
  const command = event.ctrlKey || event.metaKey;
  const list = rows as FlattenedNode[];
  /** 줄의 위치가 바뀌어도 쓰던 자리에 캐럿을 둔다. */
  const keepCaret = (change: () => unknown) => {
    change();
    store.getState().setFocus(nodeId, caret);
  };

  if (command && !shiftKey && key.toLowerCase() === 'a') {
    // 글자가 모두 골라진 상태에서 한 번 더 누르면 불릿을 고른다
    if ((window.getSelection()?.toString().length ?? 0) < text.length) return;
    event.preventDefault();
    state.selectNodes([nodeId]);
  } else if (command && shiftKey && key.toLowerCase() === 'c') {
    event.preventDefault();
    void actions.copyText([nodeId]);
  } else if (command && shiftKey && key.toLowerCase() === 'x') {
    event.preventDefault();
    // 복사하지 못했으면 지우지 않는다
    void actions.copyText([nodeId]).then((copied) => copied && store.getState().deleteNodes([nodeId]));
  } else if (command && shiftKey && key === 'Backspace') {
    event.preventDefault();
    const previous = list[list.findIndex((row) => row.id === nodeId) - 1];
    void actions.remove([nodeId]).then((removed) => {
      if (removed && previous) store.getState().setFocus(previous.id, previous.node.text.length);
    });
  } else if (key === 'Enter') {
    event.preventDefault();
    if (command) state.toggleCompleted(nodeId);
    else if (shiftKey) state.startNoteEdit(nodeId);
    else {
      const { before, after } = splitTextAtCaret(text, caret);
      state.splitNode(nodeId, before, after);
    }
  } else if (key === 'Tab') {
    event.preventDefault();
    keepCaret(() => (shiftKey ? state.outdent(nodeId) : state.indent(nodeId)));
  } else if (key === 'Backspace' && !command && caret === 0 && window.getSelection()?.isCollapsed) {
    const previous = list[list.findIndex((row) => row.id === nodeId) - 1];
    if (!previous) return;
    event.preventDefault();
    const { mergedText, caretOffset } = mergeTextAtCaret(previous.node.text, text);
    state.joinWithPrevious(nodeId, previous.id, mergedText, caretOffset);
  } else if ((key === 'ArrowUp' || key === 'ArrowDown') && !shiftKey && !command) {
    const direction = key === 'ArrowUp' ? 'up' : 'down';
    if (altKey) {
      event.preventDefault();
      keepCaret(() => state.moveNodesStep([nodeId], direction));
      return;
    }
    // 노트가 있으면 아래로 갈 때 노트를 먼저 지난다
    if (direction === 'down' && list.find((row) => row.id === nodeId)?.node.note) {
      event.preventDefault();
      state.startNoteEdit(nodeId);
      return;
    }
    const next = getNextFocusId(list, nodeId, direction);
    if (!next) return;
    event.preventDefault();
    state.setFocus(next, caret);
  }
}
