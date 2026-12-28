import type { DocumentEditor, Measure } from 'editor-blocknote';
import { DocumentOutline, EditorView, FindReplacePanel, PropertiesView, WordCount, type EditorViewProps } from 'editor-blocknote/react';
import { Profiler, useLayoutEffect, useState, type ProfilerOnRenderCallback, type ReactNode } from 'react';

export const PARTS = ['본문', '찾기', '속성', '목차', '글자 수'] as const;

export interface SurfaceProps {
  markdown: string;
  extensions: EditorViewProps['extensions'];
  /** 목차, 글자 수처럼 앱이 편집기 둘레에 놓는 것까지 띄울지 */
  withPanels: boolean;
  measure: Measure;
  onEditor: (editor: DocumentEditor) => void;
  /** 둘레의 화면까지 붙었다 */
  onReady: () => void;
  onRender: ProfilerOnRenderCallback;
}

/** 앱의 blockEditor.tsx와 같은 모양으로 편집기를 띄운다 */
export function Surface({ markdown, extensions, withPanels, measure, onEditor, onReady, onRender }: SurfaceProps) {
  const [editor, setEditor] = useState<DocumentEditor | null>(null);
  useLayoutEffect(() => {
    if (editor) onReady();
  }, [editor, onReady]);
  const part = (name: (typeof PARTS)[number], children: ReactNode) => <Profiler id={name} onRender={onRender}>{children}</Profiler>;
  const around = withPanels ? editor : null;
  return (
    <>
      {around && part('찾기', <FindReplacePanel editor={around} />)}
      {around && part('속성', <PropertiesView editor={around} />)}
      {part('본문', <EditorView markdown={markdown} extensions={extensions} measure={measure} onChange={() => {}} onReady={(ready) => (onEditor(ready), setEditor(ready))} />)}
      {around && part('목차', <DocumentOutline editor={around} />)}
      {around && part('글자 수', <WordCount editor={around} />)}
    </>
  );
}
