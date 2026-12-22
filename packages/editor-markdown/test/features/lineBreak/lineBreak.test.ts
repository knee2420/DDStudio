import { describe, expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

describe('블록 안 줄 바꿈', () => {
  test('커서 자리에서 줄을 바꾼다', () => {
    expect(editMarkdown('앞뒤\n', (editor) => editor.chain().setTextSelection(2).setHardBreak().run())).toBe('앞  \n뒤\n');
  });
});
