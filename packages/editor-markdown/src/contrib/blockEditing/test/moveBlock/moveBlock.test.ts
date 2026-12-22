import { expect, test } from 'vitest';
import { findRanges } from '../../../../index';
import { editMarkdown } from '../../../../../test/editMarkdown';

test.each([
  ['문단', '가\n\n나\n\n다\n', 5, '나\n\n가\n\n다\n'],
  ['목록의 항목', '- 가\n- 나\n', 8, '- 나\n- 가\n'],
])('%s을 위로 옮긴다', (_name, markdown, cursor, expected) => {
  expect(editMarkdown(markdown, (editor) => editor.chain().setTextSelection(cursor).moveBlockUp().run())).toBe(expected);
});

test('맨 위에서는 움직이지 않는다', () => {
  expect(editMarkdown('가\n\n나\n', (editor) => editor.chain().setTextSelection(1).moveBlockUp().run())).toBe('가\n\n나\n');
});

test.each([
  ['목록의 첫 항목은 목록 위 문단 앞으로', 'moveBlockUp', '문단\n\n- 하나\n- 둘\n', '하나', '- 하나\n\n문단\n\n- 둘\n'],
  ['목록 아래 문단은 마지막 항목 앞으로', 'moveBlockUp', '- 하나\n- 둘\n\n문단\n', '문단', '- 하나\n\n문단\n\n- 둘\n'],
  ['목록의 마지막 항목은 아래 문단 뒤로', 'moveBlockDown', '- 하나\n- 둘\n\n문단\n', '둘', '- 하나\n\n문단\n\n- 둘\n'],
  ['사이에 있던 것이 빠지면 목록이 이어진다', 'moveBlockUp', '- 하나\n\n문단\n\n- 둘\n', '둘', '- 하나\n- 둘\n\n문단\n'],
  ['종류가 다른 목록에는 섞이지 않는다', 'moveBlockDown', '- 하나\n\n문단\n\n- [ ] 할 일\n', '문단', '- 하나\n\n- [ ] 할 일\n\n문단\n'],
  ['하위 항목은 윗 항목 밖으로 나가지 않는다', 'moveBlockUp', '- 하나\n  - 하위\n', '하위', '- 하나\n  - 하위\n'],
  ['인용은 통째로', 'moveBlockUp', '문단\n\n> 인용\n', '인용', '> 인용\n\n문단\n'],
  ['열 나누기는 통째로 건너뛴다', 'moveBlockUp', ':::columns\n\n:::column\n\n왼쪽\n\n:::\n\n:::column\n\n오른쪽\n\n:::\n\n:::\n\n문단\n', '문단', '문단\n\n:::columns\n\n:::column\n\n왼쪽\n\n:::\n\n:::column\n\n오른쪽\n\n:::\n\n:::\n'],
] as const)('%s', (_name, command, markdown, cursor, expected) => {
  expect(
    editMarkdown(markdown, (editor) => {
      editor.commands.setTextSelection(findRanges(editor, { quote: cursor })[0].to);
      editor.commands[command]();
      // 커서는 옮긴 글자를 따라간다
      expect(editor.state.selection.$from.parent.textContent).toBe(cursor);
    }),
  ).toBe(expected);
});
