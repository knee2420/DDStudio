import { describe, expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

describe('번호 매기기', () => {
  test('문단을 번호 목록으로 바꾼다', () => {
    expect(editMarkdown('글자\n', (editor) => editor.updateBlock(editor.document[0], { type: 'numberedListItem' }))).toBe('1. 글자\n');
  });
});
