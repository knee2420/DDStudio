import { describe, expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

describe('취소선', () => {
  test('고른 글자에 취소선을 긋는다', () => {
    expect(editMarkdown('글자\n', (editor) => editor.chain().selectAll().toggleStrike().run())).toBe('~~글자~~\n');
  });
});
