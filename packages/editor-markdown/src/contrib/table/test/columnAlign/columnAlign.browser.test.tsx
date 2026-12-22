import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('열 전체를 맞추고 푼다', async () => {
  const opened = await openEditor('| a | b |\n| --- | --- |\n| c | d |\n');
  opened.cursorAfter('d');
  await userEvent.click(page.getByRole('button', { name: '오른쪽 맞춤' }));
  await expect.poll(opened.markdown).toMatch(/\| --- \| -+: \|/);
  await userEvent.click(page.getByRole('button', { name: '오른쪽 맞춤' }));
  await expect.poll(opened.markdown).toBe('| a | b |\n| --- | --- |\n| c | d |\n');
});
