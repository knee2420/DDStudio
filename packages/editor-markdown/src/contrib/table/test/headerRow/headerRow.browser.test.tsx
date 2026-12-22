import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('헤더 행을 끄면 HTML 표로, 켜면 다시 Markdown 표로 저장한다', async () => {
  const opened = await openEditor('| a | b |\n| --- | --- |\n| c | d |\n');
  opened.cursorAfter('d');
  await userEvent.click(page.getByRole('button', { name: '헤더 행' }));
  await expect.poll(opened.markdown).toMatch(/^<table>/);
  await userEvent.click(page.getByRole('button', { name: '헤더 행' }));
  await expect.poll(opened.markdown).toBe('| a | b |\n| --- | --- |\n| c | d |\n');
});
