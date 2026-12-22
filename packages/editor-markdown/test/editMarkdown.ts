import type { AnyExtension, Editor } from '@tiptap/core';
import { contribExtensions, createEditor } from '../src/index';

/** 기능 테스트 도우미: contrib를 모두 켜고 Markdown을 열어 고친 뒤 Markdown으로 돌려준다 */
export function editMarkdown(markdown: string, edit: (editor: Editor) => void, extensions: AnyExtension[] = contribExtensions()): string {
  const editor = createEditor({ markdown, extensions });
  edit(editor);
  const result = editor.getMarkdown();
  editor.destroy();
  return result;
}
