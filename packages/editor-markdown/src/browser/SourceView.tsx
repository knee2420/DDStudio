import { isSuggestChangesEnabled } from '@handlewithcare/prosemirror-suggest-changes';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { Textarea } from 'design-kit/core/inputs/textarea';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { MessageKey } from '../common/messageKey';
import { servicesOf } from '../common/services';
import { message } from './messages';
import './sourceView.css';

/** 지우자는 제안이 달린 것 */
const isDeleted = (node: ProseMirrorNode) => node.marks.some(({ type }) => type.name === 'deletion');

interface SourceViewProps extends NodeViewProps {
  /** 원본을 담은 속성 */
  attribute: string;
  /** 적는 칸의 이름 */
  label: MessageKey;
  /** 비어 있을 때 보일 글자 */
  empty: MessageKey;
  /** 적는 칸에 흐리게 보일 예 */
  example: string;
  /** 문장 안에 들어가는 것 */
  inline?: boolean;
  /** 원본을 그린다 */
  children: (source: string) => ReactNode;
}

/**
 * 원본을 적으면 그려서 보여 주는 것 (수식, 도표). 누르거나 고른 채 Enter를 치면 적는 칸이 열린다.
 * 적는 대로 문서에 남으므로 저장 버튼이 없다. 제안 모드에서는 글자마다 제안이 생기지 않게 닫을 때 남긴다.
 */
export function SourceView({ node, editor, getPos, selected, updateAttributes, attribute, label, empty, example, inline = false, children }: SourceViewProps) {
  const services = servicesOf(editor);
  const source = node.attrs[attribute] as string;
  const [draft, setDraft] = useState<string | null>(null);
  const closed = useRef(true);
  const input = useRef<HTMLTextAreaElement>(null);
  const editing = draft !== null && editor.isEditable;
  const open = () => {
    if (editing || !editor.isEditable || isDeleted(node)) return;
    closed.current = false;
    setDraft(source);
  };

  // 새로 넣은 빈 것은 바로 적게 한다. 여럿을 함께 골랐을 때는 열지 않는다
  useEffect(() => {
    if (!selected || editing || !(editor.state.selection instanceof NodeSelection)) return;
    if (!source) open();
    const { dom } = editor.view;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.target !== dom) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      open();
    };
    dom.addEventListener('keydown', onKeyDown, true);
    return () => dom.removeEventListener('keydown', onKeyDown, true);
  }, [selected, editing]);

  useEffect(() => {
    if (!editing) return;
    // 메뉴가 편집기로 돌려주는 초점보다 나중에 옮긴다
    const frame = requestAnimationFrame(() => {
      input.current?.focus({ preventScroll: true });
      input.current?.setSelectionRange(-1, -1);
    });
    return () => cancelAnimationFrame(frame);
  }, [editing]);

  const write = (value: string) => {
    setDraft(value);
    if (!isSuggestChangesEnabled(editor.state)) updateAttributes({ [attribute]: value });
  };

  const close = (backToText: boolean) => {
    // 초점을 편집기로 돌려주면 초점을 잃었다는 알림이 한 번 더 온다
    if (closed.current) return;
    closed.current = true;
    const pos = getPos();
    setDraft(null);
    if (pos === undefined || draft === null) return;
    editor.commands.command(({ tr, dispatch }) => {
      if (!dispatch) return true;
      const end = pos + node.nodeSize;
      // 비워 둔 문장 속 수식은 보이지도 저장되지도 않는다
      if (inline && !draft.trim()) tr.delete(pos, end);
      else if (draft !== source) tr.setNodeMarkup(pos, null, { ...node.attrs, [attribute]: draft }, node.marks);
      if (backToText) tr.setSelection(TextSelection.near(tr.doc.resolve(tr.mapping.map(end)))).scrollIntoView();
      return true;
    });
    if (backToText) editor.view.focus();
  };

  const shown = draft ?? source;
  const Tag = inline ? 'span' : 'div';
  return (
    <NodeViewWrapper as={Tag} className="dd-source" data-inline={inline}>
      <Tag className="dd-source-result" data-drag-handle={inline ? undefined : ''} onClick={open}>
        {shown.trim() ? children(shown) : <span className="dd-source-empty">{message(services, empty)}</span>}
      </Tag>
      {editing && (
        <Textarea variant="plain"
          ref={input}
          className="dd-source-text"
          value={draft}
          rows={1}
          spellCheck={false}
          placeholder={example}
          aria-label={message(services, label)}
          onChange={(event) => write(event.target.value)}
          onKeyDown={(event) => {
            const done = event.key === 'Escape' || (event.key === 'Enter' && (inline || event.ctrlKey || event.metaKey));
            if (!done || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            close(true);
          }}
          // 다른 창으로 잠시 간 것이면 열어 둔다
          onBlur={(event) => document.activeElement !== event.target && close(false)}
        />
      )}
    </NodeViewWrapper>
  );
}
