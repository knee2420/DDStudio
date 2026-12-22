import type { Editor } from '@tiptap/core';
import { describe, expect, test } from 'vitest';
import { contribExtensions, createEditor } from '../src/index';

const SOURCE = '---\ntitle: 제목\n---\n\n하나 <kbd>K</kbd> **"둘"**은 1~3장, 4~5장\n\n:::callout {type="tip"}\n\n안\n\n:::\n';
const markdown = { contentType: 'markdown' } as const;

/** Tiptap의 Markdown 확장이 주는 API가 우리 변환기로 돈다 (화면 없이) */
describe('Tiptap의 Markdown API', () => {
  const edited = (source: string, edit: (editor: Editor) => void) => {
    const editor = createEditor({ markdown: source, extensions: contribExtensions() });
    edit(editor);
    const result = editor.getMarkdown();
    editor.destroy();
    return result;
  };

  test('getMarkdown: 속성까지 원본 그대로 쓴다', () => {
    expect(edited(SOURCE, () => {})).toBe(SOURCE);
  });

  test('setContent: 속성까지 바꾼다. 할 수 있는지 묻기만 하면 바꾸지 않는다', () => {
    expect(edited('---\nold: 1\n---\n\n옛 글\n', (editor) => editor.commands.setContent(SOURCE, markdown))).toBe(SOURCE);
    expect(edited('---\nold: 1\n---\n\n옛 글\n', (editor) => editor.commands.setContent('새 글', markdown))).toBe('새 글\n');
    expect(edited('글\n', (editor) => editor.commands.command(({ can }) => can().setContent(SOURCE, markdown)))).toBe('글\n');
  });

  test('insertContentAt: 블록을 넣는다', () => {
    expect(edited('앞\n\n뒤\n', (editor) => editor.commands.insertContentAt(3, '- **굵게**\n- 둘', markdown))).toBe('앞\n\n- **굵게**\n- 둘\n\n뒤\n');
  });

  test('insertContent: 문단 하나도 블록으로 넣는다. 문장 안의 글자는 replaceMarkdown으로 바꾼다', () => {
    expect(edited('앞뒤\n', (editor) => editor.chain().setTextSelection(2).insertContent('**굵게**', markdown).run())).toBe('앞\n\n**굵게**\n\n뒤\n');
    expect(edited('앞 뒤\n', (editor) => editor.commands.replaceMarkdown({ at: { quote: '뒤' }, markdown: '**굵게**' }))).toBe('앞 **굵게**\n');
  });
});
