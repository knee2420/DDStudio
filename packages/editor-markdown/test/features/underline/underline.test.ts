import { describe, expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

describe('밑줄', () => {
  test('고른 글자에 밑줄을 긋는다', () => {
    expect(editMarkdown('글자\n', (editor) => editor.chain().selectAll().toggleUnderline().run())).toBe('<u>글자</u>\n');
  });
});
