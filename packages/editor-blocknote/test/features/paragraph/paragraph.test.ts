import { describe, expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

describe('텍스트', () => {
  test('제목을 문단으로 되돌린다', () => {
    expect(editMarkdown('# 글자\n', (editor) => editor.updateBlock(editor.document[0], { type: 'paragraph' }))).toBe('글자\n');
  });
});
