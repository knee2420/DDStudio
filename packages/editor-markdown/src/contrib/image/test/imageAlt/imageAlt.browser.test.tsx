import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('이미지를 누르고 대체 텍스트를 고친다', async () => {
  const opened = await openEditor('![산](그림.png)\n');
  await userEvent.click(page.getByRole('img', { name: '산' }));
  await userEvent.fill(page.getByLabelText('대체 텍스트'), '바다');
  await expect.poll(opened.markdown).toBe('![바다](그림.png)\n');
});
