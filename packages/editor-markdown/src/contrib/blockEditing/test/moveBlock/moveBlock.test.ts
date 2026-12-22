import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';

test.each([
  ['문단', '가\n\n나\n\n다\n', 5, '나\n\n가\n\n다\n'],
  ['목록의 항목', '- 가\n- 나\n', 8, '- 나\n- 가\n'],
])('%s을 위로 옮긴다', (_name, markdown, cursor, expected) => {
  expect(editMarkdown(markdown, (editor) => editor.chain().setTextSelection(cursor).moveBlockUp().run())).toBe(expected);
});

test('맨 위에서는 움직이지 않는다', () => {
  expect(editMarkdown('가\n\n나\n', (editor) => editor.chain().setTextSelection(1).moveBlockUp().run())).toBe('가\n\n나\n');
});
