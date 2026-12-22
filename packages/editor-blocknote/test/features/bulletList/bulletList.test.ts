import { describe, expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

describe('글머리 기호', () => {
  test('문단을 글머리 기호 목록으로 바꾼다', () => {
    expect(editMarkdown('글자\n', (editor) => editor.updateBlock(editor.document[0], { type: 'bulletListItem' }))).toBe('- 글자\n');
  });
});
