import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';

test.each([
  ['문단', '가\n\n나\n', 2, '가\n\n가\n\n나\n'],
  ['목록의 항목', '- 가\n- 나\n', 3, '- 가\n- 가\n- 나\n'],
])('%s을 복제한다', (_name, markdown, cursor, expected) => {
  expect(editMarkdown(markdown, (editor) => editor.chain().setTextSelection(cursor).duplicateBlock().run())).toBe(expected);
});
