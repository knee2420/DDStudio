import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('행과 열을 추가하고 지운다', async () => {
  const opened = await openEditor('| a | b |\n| --- | --- |\n| c | d |\n');
  opened.cursorAfter('d');
  await userEvent.click(page.getByRole('button', { name: '아래에 행 추가' }));
  await userEvent.click(page.getByRole('button', { name: '오른쪽에 열 추가' }));
  await expect.poll(() => [opened.container.querySelectorAll('tr').length, opened.container.querySelectorAll('tr:first-child > *').length]).toEqual([3, 3]);
  opened.cursorAfter('d');
  await userEvent.click(page.getByRole('button', { name: '열 삭제' }));
  await expect.poll(() => opened.container.querySelectorAll('tr:first-child > *').length).toBe(2);
});

test('표 끝의 + 버튼: 커서가 첫 칸에 있어도 끝에 추가한다', async () => {
  const opened = await openEditor('| a | b |\n| --- | --- |\n| c | d |\n');
  opened.cursorAfter('a');
  await userEvent.click(page.getByRole('button', { name: '끝에 행 추가' }));
  await userEvent.click(page.getByRole('button', { name: '끝에 열 추가' }));
  await expect.poll(opened.markdown).toMatch(/^\| a +\| b +\| +\|\n\|.*\n\| c +\| d +\| +\|\n\| +\| +\| +\|\n$/);
});
