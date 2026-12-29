import { readSection, type EditorServices } from 'editor-blocknote';
import { contribViewExtensions, EditorView } from 'editor-blocknote/react';
import { useMemo } from 'react';

/** 문서나 그 한 부분을 읽기만 하게 */
export default function MarkdownPreview({ text, part, services }: { text: string; part: string | null; services: EditorServices }) {
  const markdown = useMemo(() => readSection(text, { target: '', heading: part }), [text, part]);
  const extensions = useMemo(() => contribViewExtensions(services), [services]);
  if (markdown === null) return <p>그 자리를 찾지 못했습니다</p>;
  if (!markdown.trim()) return <p>빈 문서입니다</p>;
  return <EditorView markdown={markdown} extensions={extensions} editable={false} />;
}
