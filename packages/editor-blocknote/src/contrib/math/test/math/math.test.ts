import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';

test('수식으로 바꾸고, 다시 본문으로 바꾼다', () => {
  const math = editMarkdown('x^2\n', (editor) => editor.updateBlock(editor.document[0], { type: 'mathBlock' }));
  expect(math).toBe('$$\nx^2\n$$\n');
  expect(editMarkdown(math, (editor) => editor.updateBlock(editor.document[0], { type: 'paragraph' }))).toBe('x^2\n');
});

test('빈 수식도 다시 열면 수식이다', () => {
  const empty = editMarkdown('$$x$$\n', (editor) => editor.updateBlock(editor.document[0], { content: [] }));
  expect(empty).toBe('$$\n$$\n');
  expect(editMarkdown(empty, (editor) => expect(editor.document[0].type).toBe('mathBlock'))).toBe(empty);
});
