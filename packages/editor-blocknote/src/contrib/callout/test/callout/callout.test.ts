import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';

test('문단을 콜아웃으로 바꾼다', () => {
  expect(editMarkdown('글자\n', (editor) => editor.updateBlock(editor.document[0], { type: 'callout', props: { type: 'tip' } }))).toBe(':::callout {type="tip"}\n\n글자\n\n:::\n');
});
