import type { AnyExtension, Editor } from '@tiptap/core';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { useEffect, useRef, useState } from 'react';
import { hasUnknownContent, keepUnknownContent, type CollaborationSession } from '../common/collaboration';
import { editorExtensions } from '../common/editorExtensions';
import { isMarkdownUpdate } from '../common/markdownEditing';
import { servicesOf } from '../common/services';
import { message } from './messages';
import { BlockPlaceholder } from './placeholder';
import './bulletList.css';
import './editorView.css';
import './heading.css';

export interface EditorViewProps {
  /** 처음 내용 (Markdown). 처음 한 번만 읽는다. 그 뒤에 파일이 바깥에서 바뀌면 `editor.commands.updateMarkdown(markdown)`으로 넘긴다 */
  markdown: string;
  /** 바깥에서 꽂는 확장. 처음 한 번만 읽는다 */
  extensions?: AnyExtension[];
  /** 함께 고치는 문서. 처음 한 번만 읽는다. 문서에 이미 내용이 있으면 markdown 대신 그 내용을 띄운다 */
  collaboration?: CollaborationSession;
  /** 내용이 바뀔 때마다 Markdown으로 알려 준다 */
  onChange?: (markdown: string) => void;
  /** 편집기가 준비되면 넘겨준다. 옆 목차나 찾기처럼 바깥에 놓는 화면이 쓴다 */
  onReady?: (editor: Editor) => void;
  /** false면 읽기 전용으로 보여 준다. 기본 true */
  editable?: boolean;
}

/** 편집 화면 */
export function EditorView({ markdown, extensions, collaboration, onChange, onReady, editable = true }: EditorViewProps) {
  const [initial] = useState(() => ({ extensions: [...editorExtensions(extensions, collaboration), BlockPlaceholder], content: markdown }));
  // 마지막으로 알려 준 Markdown. 문서 끝 빈 문단이 자동으로 붙는 것처럼 저장할 내용이 그대로인 변경은 알리지 않는다.
  const lastMarkdown = useRef<string | null>(null);

  const editor = useEditor({
    ...(collaboration && keepUnknownContent),
    ...initial,
    contentType: 'markdown',
    editable,
    onUpdate: ({ editor, transaction }) => {
      // 모르는 내용이 빠진 채로 저장되지 않게 알리지 않는다
      if (hasUnknownContent(editor)) return;
      lastMarkdown.current ??= editor.markdown!.serialize(transaction.before.toJSON());
      const next = editor.getMarkdown();
      if (next === lastMarkdown.current) return;
      lastMarkdown.current = next;
      if (!isMarkdownUpdate(transaction)) onChange?.(next);
    },
  });

  const paused = useEditorState({ editor, selector: ({ editor }) => hasUnknownContent(editor) });

  // useEditor는 띄운 뒤에 바뀐 editable을 반영하지 않고, 멈춘 동안 다시 그리면 읽기 전용으로 바꿔 둔다. 그래서 직접 넘긴다
  useEffect(() => {
    editor.setEditable(editable, false);
  }, [editor, editable, paused]);

  const ready = useRef(onReady);
  ready.current = onReady;
  useEffect(() => {
    ready.current?.(editor);
  }, [editor]);

  return (
    <>
      {paused && (
        <p className="dd-notice" role="status">
          {message(servicesOf(editor), 'editor.unknownContent')}
        </p>
      )}
      <EditorContent editor={editor} className="dd-editor" />
    </>
  );
}
