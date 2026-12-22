import { describe, expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

describe('기울임', () => {
  test('고른 글자를 기울인다', () => {
    expect(editMarkdown('글자\n', (editor) => editor.chain().selectAll().toggleItalic().run())).toBe('*글자*\n');
  });
});
