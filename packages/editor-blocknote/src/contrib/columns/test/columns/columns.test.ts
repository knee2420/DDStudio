import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';

const COLUMNS = ':::columns\n\n:::column\n\n왼쪽\n\n:::\n\n:::column\n\n오른쪽\n\n:::\n\n:::\n';

test('화면 없이 너비를 정한다. 열의 수와 다르면 하지 않는다', () => {
  expect(editMarkdown(COLUMNS, (editor) => editor.commands.setColumnWidths({ pos: 1, widths: [30, 70] }))).toBe(
    COLUMNS.replace(':::column\n\n왼', ':::column {width="30"}\n\n왼').replace(':::column\n\n오', ':::column {width="70"}\n\n오'),
  );
  editMarkdown(COLUMNS, (editor) => expect(editor.commands.setColumnWidths({ pos: 1, widths: [100] })).toBe(false));
});
