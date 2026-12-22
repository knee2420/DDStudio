import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';

test('문단을 콜아웃으로 감싼다', () => {
  expect(editMarkdown('글자\n', (editor) => editor.commands.setCallout('tip'))).toBe(':::callout {type="tip"}\n\n글자\n\n:::\n');
});
