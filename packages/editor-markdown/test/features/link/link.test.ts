import { describe, expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

describe('링크', () => {
  test('고른 글자에 주소를 건다', () => {
    expect(editMarkdown('글자\n', (editor) => editor.chain().selectAll().setLink({ href: 'https://example.com' }).run())).toBe('[글자](https://example.com)\n');
  });
});
