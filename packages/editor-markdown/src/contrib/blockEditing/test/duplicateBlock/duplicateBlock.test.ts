import { expect, test } from 'vitest';
import { findRanges } from '../../../../index';
import { editMarkdown } from '../../../../../test/editMarkdown';

test.each([
  ['문단', '가\n\n나\n', 2, '가\n\n가\n\n나\n'],
  ['목록의 항목', '- 가\n- 나\n', 3, '- 가\n- 가\n- 나\n'],
])('%s을 복제한다', (_name, markdown, cursor, expected) => {
  expect(editMarkdown(markdown, (editor) => editor.chain().setTextSelection(cursor).duplicateBlock().run())).toBe(expected);
});

test.each([
  ['항목은 하위 항목까지', '- 하나\n  - 하위\n- 둘\n', '하나', '하나', '- 하나\n  - 하위\n- 하나\n  - 하위\n- 둘\n'],
  ['마지막 항목과 아래 제목', '- 하나\n- 둘\n\n## 제목\n\n끝\n', '둘', '제목', '- 하나\n- 둘\n\n## 제목\n\n- 둘\n\n## 제목\n\n끝\n'],
])('%s 복제한다', (_name, markdown, from, to, expected) => {
  expect(
    editMarkdown(markdown, (editor) => {
      editor.commands.setTextSelection({ from: findRanges(editor, { quote: from })[0].from, to: findRanges(editor, { quote: to })[0].to });
      editor.commands.duplicateBlock();
    }),
  ).toBe(expected);
});

test('탭은 밖까지 이어서 고르면 통째로 지운다', () => {
  const tabs = ':::tabs\n\n:::tab {title="1"}\n\n하나\n\n:::\n\n:::tab {title="2"}\n\n둘\n\n:::\n\n:::\n';
  const remove = (to: string) =>
    editMarkdown(`${tabs}\n아래\n\n끝\n`, (editor) => {
      editor.commands.setTextSelection({ from: findRanges(editor, { quote: '하나' })[0].from, to: findRanges(editor, { quote: to })[0].to });
      editor.commands.deleteBlock();
    });
  expect(remove('아래')).toBe('끝\n');
  expect(remove('하나')).toContain('둘');
});
