import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { editMarkdown } from '../../../../../test/editMarkdown';
import { openEditor } from '../../../../../test/openEditor';

test('색을 입히고 없앤다', async () => {
  const opened = await openEditor('| a | b |\n| --- | --- |\n| c | d |\n');
  opened.cursorAfter('d');
  await userEvent.click(page.getByRole('button', { name: '노랑' }));
  await expect.poll(opened.markdown).toContain('<td data-color="yellow">');
  expect(getComputedStyle(page.getByText('d', { exact: true }).element().closest('td')!).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
  const saved = opened.markdown();
  expect(editMarkdown(saved, () => {})).toBe(saved);

  await userEvent.click(page.getByRole('button', { name: '색 없음' }));
  await expect.poll(opened.markdown).toBe('| a | b |\n| --- | --- |\n| c | d |\n');
});
