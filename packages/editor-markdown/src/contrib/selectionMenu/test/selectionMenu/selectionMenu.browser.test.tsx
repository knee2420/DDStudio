import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('굵게, 링크, 블록 전환', async () => {
  const opened = await openEditor('하나 둘\n');
  opened.select('둘');
  await userEvent.click(page.getByRole('button', { name: '굵게' }));
  await expect.poll(opened.markdown).toBe('하나 **둘**\n');

  await userEvent.click(page.getByRole('button', { name: '링크' }));
  await userEvent.fill(page.getByLabelText('주소'), 'https://example.com');
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toBe('하나 [**둘**](https://example.com)\n');

  await page.getByRole('combobox', { name: '블록 전환' }).click();
  await page.getByRole('option', { name: '제목 1' }).click();
  await expect.poll(opened.markdown).toBe('# 하나 [**둘**](https://example.com)\n');
});

test('고른 글자를 덮지 않고 위에 뜬다', async () => {
  const opened = await openEditor(`${'위\n\n'.repeat(5)}하나 둘\n`);
  opened.select('둘');
  const menu = page.getByRole('toolbar');
  await expect.element(menu).toBeVisible();
  const line = page.getByText('하나 둘').element().getBoundingClientRect();
  await expect.poll(() => menu.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(line.top + 1);
});

test('고른 글자가 없으면 뜨지 않는다', async () => {
  const opened = await openEditor('하나\n');
  opened.cursorAfter('하나');
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(page.getByRole('button', { name: '굵게' }).elements()).toHaveLength(0);
});
