import { describe, expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

describe('인용', () => {
  test('문단을 인용으로 바꾼다', () => {
    expect(editMarkdown('글자\n', (editor) => editor.updateBlock(editor.document[0], { type: 'quote' }))).toBe('> 글자\n');
  });
});
