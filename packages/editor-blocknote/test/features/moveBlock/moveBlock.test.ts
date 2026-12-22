import { expect, test } from 'vitest';
import { findRanges } from '../../../src/index';
import { editMarkdown } from '../../editMarkdown';

test.each([
  ['문단을 위로', 'moveBlocksUp', '가\n\n나\n\n다\n', '나', '나\n\n가\n\n다\n'],
  ['목록의 항목을 위로', 'moveBlocksUp', '- 가\n- 나\n', '나', '- 나\n- 가\n'],
  ['맨 위에서는 그대로', 'moveBlocksUp', '가\n\n나\n', '가', '가\n\n나\n'],
  ['목록의 첫 항목은 목록 위 문단 앞으로', 'moveBlocksUp', '문단\n\n- 하나\n- 둘\n', '하나', '- 하나\n\n문단\n\n- 둘\n'],
  ['목록의 마지막 항목은 아래 문단 뒤로', 'moveBlocksDown', '- 하나\n- 둘\n\n문단\n', '둘', '- 하나\n\n문단\n\n- 둘\n'],
] as const)('%s', (_name, command, markdown, cursor, expected) => {
  expect(
    editMarkdown(markdown, (editor) => {
      editor.commands.setTextSelection(findRanges(editor, { quote: cursor })[0].to);
      editor[command]();
    }),
  ).toBe(expected);
});
