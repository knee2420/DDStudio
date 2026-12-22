import { describe, expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

describe('인라인 코드', () => {
  test('고른 글자를 코드로 바꾼다', () => {
    expect(editMarkdown('글자\n', (editor) => editor.chain().selectAll().toggleCode().run())).toBe('`글자`\n');
  });
});
