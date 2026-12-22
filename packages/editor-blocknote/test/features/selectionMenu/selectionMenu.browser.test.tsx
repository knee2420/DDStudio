import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../openEditor';

test('굵게, 링크', async () => {
  const opened = await openEditor('하나 둘\n');
  opened.select('둘');
  await userEvent.click(page.getByRole('button', { name: '진하게' }));
  await expect.poll(opened.markdown).toBe('하나 **둘**\n');
  await userEvent.click(page.getByRole('button', { name: '링크 만들기' }));
  await userEvent.keyboard('https://example.com{Enter}');
  await expect.poll(opened.markdown).toBe('하나 [**둘**](https://example.com)\n');
});

test('고른 글자가 없으면 뜨지 않는다', async () => {
  const opened = await openEditor('하나\n');
  opened.cursorAfter('하나');
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(page.getByRole('button', { name: '진하게' }).elements()).toHaveLength(0);
});
