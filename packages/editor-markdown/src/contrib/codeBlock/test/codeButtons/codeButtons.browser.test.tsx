import { expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('복사: 코드만 복사한다', async () => {
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  await openEditor('```js\nconst a = 1;\n```\n');
  await userEvent.click(page.getByRole('button', { name: '복사' }));
  expect(writeText).toHaveBeenCalledWith('const a = 1;');
  await expect.element(page.getByRole('button', { name: '복사됨' })).toBeVisible();
});

test('줄 바꿈: 보기만 바뀌고 파일은 그대로다', async () => {
  const opened = await openEditor('```js\nconst a = 1;\n```\n');
  await userEvent.click(page.getByRole('button', { name: '줄 바꿈' }));
  await expect.poll(() => getComputedStyle(opened.container.querySelector('pre code')!).whiteSpace).toBe('pre-wrap');
  expect(opened.markdown()).toBe('```js\nconst a = 1;\n```\n');
});
