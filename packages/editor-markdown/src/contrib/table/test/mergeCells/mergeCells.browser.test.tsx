import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { editMarkdown } from '../../../../../test/editMarkdown';
import { openEditor } from '../../../../../test/openEditor';

test('고른 셀을 합치고 다시 나눈다', async () => {
  const opened = await openEditor('| a | b |\n| --- | --- |\n| c | d |\n');
  const cells: number[] = [];
  opened.editor.state.doc.descendants((node, pos) => void (node.type.name === 'tableCell' && cells.push(pos)));
  opened.editor.chain().focus().setCellSelection({ anchorCell: cells[0], headCell: cells[1] }).run();
  await userEvent.click(page.getByRole('button', { name: '셀 병합' }));
  await expect.poll(opened.markdown).toContain('colspan="2"');
  const saved = opened.markdown();
  expect(editMarkdown(saved, () => {})).toBe(saved);

  await userEvent.click(page.getByRole('button', { name: '셀 나누기' }));
  await expect.poll(opened.markdown).not.toContain('colspan');
});
