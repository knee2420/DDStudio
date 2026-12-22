import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';

test('문단을 할 일로 바꾼다', () => {
  expect(editMarkdown('글자\n', (editor) => editor.updateBlock(editor.document[0], { type: 'checkListItem' }))).toBe('- [ ] 글자\n');
});
