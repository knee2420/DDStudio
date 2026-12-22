import { describe, expect, test } from 'vitest';
import { after, editMarkdown } from '../../editMarkdown';

describe('블록 안 줄 바꿈', () => {
  test('커서 자리에서 줄을 바꾼다', () => {
    expect(editMarkdown('앞뒤\n', (editor) => editor.commands.insertContentAt(after(editor, '앞'), { type: 'hardBreak' }))).toBe('앞  \n뒤\n');
  });
});
