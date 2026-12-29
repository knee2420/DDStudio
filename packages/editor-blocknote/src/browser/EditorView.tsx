import { FilePanelController, useEditorState } from '@blocknote/react';
import { BlockNoteView } from '@blocknote/mantine';
import type { EditorEvents } from '@tiptap/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { hasUnknownContent } from '../common/collaboration';
import type { CollaborationSession } from '../common/collaborationSession';
import type { Contribution, DocumentEditor } from '../common/DocumentEditor';
import { isMarkdownUpdate } from '../common/markdownEditing';
import { withoutMeasure, type Measure } from '../common/measure';
import { openDocumentEditor } from '../common/openDocumentEditor';
import { AddressPanel } from './AddressPanel';
import { useBlockDrag } from './blockDrag/blockDrag';
import { editorDictionary } from './dictionary';
import { BlockSideMenu, EmojiPicker, SelectionMenu, SlashMenu } from './menus';
import { message } from './messages';
import { pasteHandler } from './paste';
import { removeUnusedStyles } from './unusedStyles';
import { useSelectionBehavior } from './useSelectionBehavior';
import { viewContributionsOf } from './viewContribution';
import './editorView.css';

export interface EditorViewProps {
  /** 처음 내용 (Markdown). 처음 한 번만 읽는다. 그 뒤에 파일이 바깥에서 바뀌면 `editor.commands.updateMarkdown(markdown)`으로 넘긴다 */
  markdown: string;
  /** 켤 기능. 처음 한 번만 읽는다 */
  extensions?: readonly Contribution[];
  /** 함께 고치는 문서. 처음 한 번만 읽는다. 문서에 이미 내용이 있으면 markdown 대신 그 내용을 띄운다 */
  collaboration?: CollaborationSession;
  /** 내용이 바뀔 때마다 Markdown으로 알려 준다 */
  onChange?: (markdown: string) => void;
  /** 편집기가 준비되면 넘겨준다. 옆 목차나 찾기처럼 바깥에 놓는 화면이 쓴다 */
  onReady?: (editor: DocumentEditor) => void;
  /** false면 읽기 전용으로 보여 준다. 기본 true */
  editable?: boolean;
  /** 여는 일과 고친 뒤의 일을 잰다. 처음 한 번만 읽는다. 비우면 재지 않는다 */
  measure?: Measure;
}

/** 편집 화면 (BlockNote의 화면에 우리 기능의 화면을 더한 것) */
export function EditorView({ markdown, extensions = [], collaboration, onChange, onReady, editable = true, measure = withoutMeasure }: EditorViewProps) {
  const [editor, setEditor] = useState<DocumentEditor | null>(null);
  const isOpened = useRef(false);
  // 그리는 도중에 만들면, React가 그리다 말고 다시 시작할 때마다 편집기를 새로 만든다. 화면에 놓인 뒤에 한 번만 만든다
  useLayoutEffect(() => {
    if (isOpened.current) return;
    isOpened.current = true;
    removeUnusedStyles();
    setEditor(open({ markdown, extensions, collaboration, editable, measure }));
  }, []);
  return editor && <OpenedEditor editor={editor} editable={editable} measure={measure} onChange={onChange} onReady={onReady} />;
}

function OpenedEditor({ editor, editable, measure, onChange, onReady }: Required<Pick<EditorViewProps, 'editable' | 'measure'>> & Pick<EditorViewProps, 'onChange' | 'onReady'> & { editor: DocumentEditor }) {
  const [meter] = useState(() => measure);
  const change = useRef(onChange);
  change.current = onChange;
  useEffect(() => {
    // 마지막으로 알려 준 Markdown. 저장할 내용이 그대로인 변경은 알리지 않는다
    let last: string | null = null;
    // 견줄 글은 한가할 때 미리 만든다. 첫 글자를 칠 때 만들면 그 글자가 늦는다
    const idle = requestIdleCallback(() => {
      if (!hasUnknownContent(editor)) last ??= meter('markdown.serialize', () => editor.getMarkdown());
    });
    const onUpdate = ({ transaction }: EditorEvents['update']) => {
      // 모르는 내용이 빠진 채로 저장되지 않게 알리지 않는다
      if (hasUnknownContent(editor)) return;
      last ??= meter('markdown.serialize', () => editor.markdown.serialize(transaction.before.toJSON()));
      const next = meter('markdown.serialize', () => editor.getMarkdown());
      if (next === last) return;
      last = next;
      if (!isMarkdownUpdate(transaction)) change.current?.(next);
    };
    editor._tiptapEditor.on('update', onUpdate);
    return () => {
      cancelIdleCallback(idle);
      editor._tiptapEditor.off('update', onUpdate);
    };
  }, [editor, meter]);

  const ready = useRef(onReady);
  ready.current = onReady;
  useEffect(() => ready.current?.(editor), [editor]);
  useSelectionBehavior(editor);
  useBlockDrag(editor);

  const paused = useEditorState({ editor, selector: () => hasUnknownContent(editor) });
  return (
    <>
      {paused && (
        <p className="dd-notice" role="status">
          {message(editor.services, 'editor.unknownContent')}
        </p>
      )}
      {/* 표와 링크 메뉴는 BlockNote가 띄운다. 우리 것을 더하는 것만 따로 띄운다 */}
      <BlockNoteView editor={editor} editable={editable && !paused} theme="light" className="dd-editor" formattingToolbar={false} slashMenu={false} sideMenu={false} emojiPicker={false} filePanel={false}>
        <SlashMenu editor={editor} />
        <SelectionMenu editor={editor} />
        <BlockSideMenu editor={editor} />
        <EmojiPicker />
        <FilePanelController filePanel={AddressPanel} />
        {viewContributionsOf(editor).map(({ name, ui: Ui }) => Ui && <Ui key={name} editor={editor} />)}
      </BlockNoteView>
    </>
  );
}

function open({ editable, ...given }: Required<Pick<EditorViewProps, 'markdown' | 'extensions' | 'editable' | 'measure'>> & Pick<EditorViewProps, 'collaboration'>): DocumentEditor {
  const services = given.extensions.find((contribution) => contribution.services)?.services ?? {};
  const editor = openDocumentEditor({ ...given, dictionary: editorDictionary(services), options: { uploadFile: services.saveFile, dropCursor: { width: 2, color: 'var(--dd-accent)' }, resolveFileUrl: async (path) => services.resolveFile?.(path) ?? path, pasteHandler } });
  editor.isEditable = editable;
  const { mount } = editor;
  editor.mount = (element) => given.measure('editor.mount', () => mount(element));
  return editor;
}
