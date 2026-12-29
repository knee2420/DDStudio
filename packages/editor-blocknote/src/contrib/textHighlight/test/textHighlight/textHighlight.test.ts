import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';
import { findRanges } from '../../../../../src/index';
import { toggleTextHighlight } from '../../common/TextHighlight';

test('고른 글을 칠하고, 다시 하면 지운다', () => {
  const paint = (markdown: string) =>
    editMarkdown(markdown, (editor) => {
      editor.commands.setTextSelection(findRanges(editor, { quote: '비슷' })[0]);
      toggleTextHighlight(editor);
    });
  expect(paint('값은 비슷 했다.\n')).toBe('값은 ==비슷== 했다.\n');
  expect(paint('값은 ==비슷== 했다.\n')).toBe('값은 비슷 했다.\n');
});

test('고른 것이 없으면 기호 말고 글만 칠한다', () => {
  expect(editMarkdown('- 항목\n', (editor) => (editor.commands.setTextSelection(findRanges(editor, { quote: '항목' })[0].from), toggleTextHighlight(editor)))).toBe('- ==항목==\n');
});

test.each(['a == b == c\n', '제목\n\n====\n'])('견주는 표시는 글자다: %s', (markdown) => {
  expect(editMarkdown(markdown, () => {})).not.toContain('\\=\\=b');
});
