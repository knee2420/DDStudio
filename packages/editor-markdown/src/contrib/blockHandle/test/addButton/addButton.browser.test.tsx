import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('아래에 빈 줄을 만들고 / 메뉴를 연다', async () => {
  const opened = await openEditor('첫째\n\n둘째\n');
  await userEvent.hover(page.getByText('첫째'));
  await userEvent.click(page.getByRole('button', { name: '아래에 블록 추가' }));
  await userEvent.click(page.getByRole('option', { name: '구분선' }));
  await expect.poll(opened.markdown).toBe('첫째\n\n---\n\n둘째\n');
});
