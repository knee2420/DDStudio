import { expect, test } from 'vitest';
import { after, editMarkdown, text } from '../../editMarkdown';

test('둘레의 글을 고쳐도 HTML은 그대로다', () => {
  const markdown = '글\n\n<div align="center">\n  <b>글자</b>\n</div>\n';
  expect(editMarkdown(markdown, (editor) => editor.commands.insertContentAt(after(editor, '글'), text('!')))).toBe(markdown.replace('글\n', '글!\n'));
});
