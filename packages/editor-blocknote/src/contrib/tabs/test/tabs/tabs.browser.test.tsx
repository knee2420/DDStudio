import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

const TABS = ':::tabs\n\n:::tab {title="하나"}\n\n첫째\n\n:::\n\n:::tab {title="둘"}\n\n둘째\n\n:::\n\n:::\n';

test('탭을 누르면 그 내용만 보인다', async () => {
  await openEditor(TABS);
  await expect.element(page.getByText('첫째')).toBeVisible();
  await userEvent.click(page.getByRole('tab', { name: '둘' }));
  await expect.element(page.getByText('둘째')).toBeVisible();
  await expect.element(page.getByText('첫째')).not.toBeVisible();
});

test('이름을 고치고, 추가하고, 지운다', async () => {
  const opened = await openEditor(TABS);
  await userEvent.dblClick(page.getByRole('tab', { name: '하나' }));
  await userEvent.fill(page.getByLabelText('탭 이름'), '처음');
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toBe(TABS.replace('하나', '처음'));

  await userEvent.click(page.getByRole('button', { name: '탭 추가' }));
  await expect.poll(opened.markdown).toContain(':::tab {title="3"}');
  await userEvent.click(page.getByRole('button', { name: '탭 삭제' }));
  await expect.poll(opened.markdown).toBe(TABS.replace('하나', '처음'));
});

test('탭 안의 글을 모두 지워도 탭은 남는다', async () => {
  const opened = await openEditor(TABS);
  opened.cursorAfter('첫째');
  await userEvent.keyboard('{Backspace}{Backspace}{Backspace}{Backspace}');
  await expect.poll(opened.markdown).not.toContain('첫째');
  expect(opened.markdown()).toContain(':::tab {title="하나"}');
  expect(opened.markdown()).toContain(':::tab {title="둘"}');
});
