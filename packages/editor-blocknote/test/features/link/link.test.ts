import { describe, expect, test } from 'vitest';
import { editMarkdown, rangeOf } from '../../editMarkdown';

describe('링크', () => {
  test('고른 글자에 주소를 건다', () => {
    expect(editMarkdown('글자\n', (editor) => {
      editor.commands.setTextSelection(rangeOf(editor, '글자'));
      editor.createLink('https://example.com');
    })).toBe('[글자](https://example.com)\n');
  });
});
