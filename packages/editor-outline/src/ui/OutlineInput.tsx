import { useLayoutEffect, useMemo, useRef, type ClipboardEvent, type FocusEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { getFlatNode, isWebTarget, parseInline, type FlattenedNode } from '../core';
import { useEditorState, useOutline } from './context';
import { isOverlay, placeCaret } from './dom';
import { InlineText, sourceOffsetAt } from './InlineText';
import { handleRowKey } from './rowKeys';
import { CLIPBOARD_TYPE, useActions } from './useActions';
import { useLinkSuggest } from './useLinkSuggest';

interface OutlineInputProps {
  item: FlattenedNode;
  getRows: () => readonly FlattenedNode[];
}

/** 불릿의 글자. 편집하지 않을 때는 링크·태그를 모양으로 보이고, 누르면 글자 그대로 고친다. */
export function OutlineInput({ item, getRows }: OutlineInputProps) {
  const { store, t } = useOutline();
  const { id, node } = item;
  const { text } = node;
  const isFocused = useEditorState((s) => s.focusedNodeId === id);
  const tokens = useMemo(() => (node.nodeType === 'code' ? [] : parseInline(text)), [text, node.nodeType]);

  if (isFocused || !tokens.some((token) => token.kind !== 'text' || token.styles.length > 0)) {
    return <EditableText item={item} isFocused={isFocused} getRows={getRows} />;
  }
  const startEditing = (event: MouseEvent) => {
    // 여러 줄을 고르는 중이거나 링크를 누른 것이면 편집하지 않는다
    if (event.button !== 0 || event.shiftKey || event.defaultPrevented) return;
    event.preventDefault();
    store.getState().setFocus(id, sourceOffsetAt(event.clientX, event.clientY) ?? text.length);
  };
  return (
    <div className="dd-outline-text" role="textbox" aria-label={t('bulletText')} onMouseDown={startEditing}>
      <InlineText tokens={tokens} />
    </div>
  );
}

function EditableText({ item, isFocused, getRows }: OutlineInputProps & { isFocused: boolean }) {
  const { store, t } = useOutline();
  const actions = useActions();
  const ref = useRef<HTMLDivElement>(null);
  const suggest = useLinkSuggest(ref, item.id);
  const focusVersion = useEditorState((s) => (s.focusedNodeId === item.id ? s.focusVersion : 0));
  const { id } = item;
  const { text } = item.node;

  // 글자는 React 가 아니라 여기서만 넣는다. 치는 동안에는 이미 같으므로 건드리지 않는다
  useLayoutEffect(() => {
    const element = ref.current!;
    if (element.textContent === text) return;
    element.textContent = text;
    if (document.activeElement === element) placeCaret(element, store.getState().targetCaretOffset ?? text.length);
  }, [text, store]);

  useLayoutEffect(() => {
    if (!isFocused) return;
    const element = ref.current!;
    const { targetCaretOffset, noteEditingNodeId } = store.getState();
    if (noteEditingNodeId === id) return;
    if (document.activeElement !== element) element.focus();
    if (targetCaretOffset !== null) placeCaret(element, targetCaretOffset);
  }, [isFocused, focusVersion, id, store]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!event.nativeEvent.isComposing && suggest.handleKey(event)) return;
    handleRowKey(event, id, { store, actions, rows: getRows() });
  };

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const data = event.clipboardData;
    if (actions.pasteFiles(id, data)) return event.preventDefault();

    // 글자를 고른 채 웹 주소를 붙이면 그 글자를 링크로 만든다
    const pasted = data.getData('text/plain').trim();
    const selected = window.getSelection()?.toString() ?? '';
    if (selected && isWebTarget(pasted) && !/\s/.test(pasted)) {
      event.preventDefault();
      document.execCommand('insertText', false, `[${selected}](${pasted})`);
      return;
    }

    if (!pasted.includes('\n') && !data.types.includes(CLIPBOARD_TYPE)) return;
    const nodes = actions.readNodes(data);
    if (nodes.length === 0) return;
    event.preventDefault();
    const state = store.getState();
    const current = getFlatNode(state.getTree(), id);
    // 글자만 비었을 뿐 하위·파일·노트가 달린 불릿은 바꿔 넣지 않는다. 그것들이 함께 사라진다
    const isBlank = current?.text.trim() === '' && current.childIds.length === 0 && !current.file && !current.note;
    if (isBlank) state.replaceNodes([id], nodes);
    else state.insertNodes(id, nodes);
  };

  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    // 창만 바뀐 것이면 돌아왔을 때 이어서 쓴다
    if (document.activeElement === event.currentTarget) return;
    suggest.close();
    const next = event.relatedTarget;
    if (isOverlay(next) || (next instanceof Element && next.closest('[data-row-id]'))) return;
    if (store.getState().focusedNodeId === id) store.getState().setFocus(null);
  };

  return (
    <>
      <div
        ref={ref}
        className="dd-outline-text"
        contentEditable="plaintext-only"
        suppressContentEditableWarning
        role="textbox"
        aria-label={t('bulletText')}
        aria-activedescendant={suggest.activeId}
        data-bullet-input
        onFocus={() => {
          if (store.getState().focusedNodeId !== id) store.getState().setFocus(id);
        }}
        onInput={(event) => {
          const element = event.currentTarget;
          store.getState().updateText(id, element.textContent ?? '');
          suggest.update();
        }}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onBlur={handleBlur}
      />
      {suggest.popup}
    </>
  );
}
