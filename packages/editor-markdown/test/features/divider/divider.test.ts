import { describe, expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

describe('구분선', () => {
  test('커서 자리에 구분선을 넣는다', () => {
    expect(editMarkdown('글자\n', (editor) => editor.chain().setTextSelection(3).setHorizontalRule().run())).toBe('글자\n\n---\n');
  });
});
