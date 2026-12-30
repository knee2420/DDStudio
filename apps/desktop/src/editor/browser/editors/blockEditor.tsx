import * as blockNoteEngine from 'editor-blocknote';
import type { DocumentEditor } from 'editor-blocknote';
import { clearPickedBlocks, contribViewExtensions, DocumentOutline, EditorView, FindReplacePanel, PropertiesView, readBlockRuns, readPickedBlocks, watchPickedBlocks, WordCount } from 'editor-blocknote/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ISettingsService } from '../../../platform/settings/common/settings';
import { DocumentPropertiesCollapsedSetting } from '../../common/documentProperties';
import { createMarkdownEngineFromModule, registerMarkdownEngine } from '../../common/markdownEngine';
import type { EditorPaneProps } from '../editorPane';
import { BlockWriting } from './blockWriting';

// 브라우저에서 마크다운 편집기가 로드되면 공용 헤드리스 엔진 어댑터도 즉시 등록한다
registerMarkdownEngine(createMarkdownEngineFromModule(blockNoteEngine));

/** Markdown 문서 */
export default function BlockEditor({ model, editable, host, services, onReady, onLayout }: EditorPaneProps) {
  const [editor, setEditor] = useState<DocumentEditor | null>(null);
  const extensions = useMemo(() => contribViewExtensions(host.services(model.uri)), [host, model]);
  const [initial] = useState(() => model.text);
  const [measure] = useState(() => host.measureFor?.(model.uri));
  // 이 화면이 고친 것을 스스로에게 다시 돌려주지 않으려고 쓰는 이름표
  const view = useRef({}).current;
  const settings = services?.get(ISettingsService);
  const [propertiesState, setPropertiesState] = useState<{ uri: string; collapsed: boolean }>(() => ({
    uri: model.uri,
    collapsed: settings?.observe(DocumentPropertiesCollapsedSetting).get()[model.uri] ?? false,
  }));
  const propertiesCollapsed =
    propertiesState.uri === model.uri
      ? propertiesState.collapsed
      : (settings?.observe(DocumentPropertiesCollapsedSetting).get()[model.uri] ?? false);

  const onPropertiesCollapsedChange = (next: boolean) => {
    setPropertiesState({ uri: model.uri, collapsed: next });
    if (settings) {
      const all = settings.observe(DocumentPropertiesCollapsedSetting).get();
      settings.set(DocumentPropertiesCollapsedSetting, { ...all, [model.uri]: next });
    }
    requestAnimationFrame(onLayout);
  };

  useEffect(() => {
    if (!editor) return;
    // 편집기가 준비되는 사이에 바뀌었을 수 있다
    if (model.text !== initial) editor.commands.updateMarkdown(model.text);
    const subscription = model.onDidChange((change) => {
      if (change.view !== view) editor.commands.updateMarkdown(change.text);
      requestAnimationFrame(onLayout);
    });
    const writing = editable ? new BlockWriting(editor) : undefined;
    onReady({ focus: () => editor.focus(), find: () => openFind(editor), writing, blocks: { picked: () => readPickedBlocks(editor), read: (ids) => readBlockRuns(editor, ids), watch: (listener) => watchPickedBlocks(editor, listener), clear: () => clearPickedBlocks(editor) } });
    requestAnimationFrame(onLayout);
    return () => {
      subscription.dispose();
      writing?.dispose();
      onReady(null);
    };
  }, [editor, editable, model, initial, view, onReady, onLayout]);

  return (
    <div className="app-block-editor" data-editable={editable || undefined}>
      {editor && <FindReplacePanel editor={editor} />}
      <div className="app-block-page">
        {editor && <PropertiesView editor={editor} collapsed={propertiesCollapsed} onCollapsedChange={onPropertiesCollapsedChange} />}
        <EditorView markdown={initial} extensions={extensions} editable={editable} measure={measure} onReady={setEditor} onChange={(markdown) => model.setText(keepEnding(model.text, markdown), { origin: 'person', view })} />
      </div>
      {editor && <DocumentOutline editor={editor} />}
      {editor && <WordCount editor={editor} />}
    </div>
  );
}

/** 찾기 칸은 편집기의 단축키로 열린다 */
function openFind(editor: DocumentEditor): void {
  editor.focus();
  editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', ctrlKey: true, bubbles: true, cancelable: true }));
}

/** 편집기는 줄바꿈과 끝의 빈 줄을 자기 방식으로 쓴다. 파일의 방식을 지킨다 */
function keepEnding(before: string, after: string): string {
  const text = after.replace(/\n*$/, /\r?\n$/.test(before) || before === '' ? '\n' : '');
  return before.includes('\r\n') ? text.replace(/\r?\n/g, '\r\n') : text;
}
