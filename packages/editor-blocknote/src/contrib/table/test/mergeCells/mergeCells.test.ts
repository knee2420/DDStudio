import { expect, test } from 'vitest';
import { editTable, reopened } from '../editTable';

test('합친 셀은 저장하고 다시 열어도 같다', () => {
  const saved = editTable((content, cells) => {
    cells[1][0].props.colspan = 2;
    return { rows: [content.rows[0], { cells: [cells[1][0]] }] };
  });
  expect(saved).toContain('<td colspan="2">');
  expect(reopened(saved)).toBe(saved);
});
