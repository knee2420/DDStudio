import { describe, expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

describe('굵게', () => {
  test('고른 글자를 굵게 한다', () => {
    expect(editMarkdown('글자\n', (editor) => editor.chain().selectAll().toggleBold().run())).toBe('**글자**\n');
  });
});
