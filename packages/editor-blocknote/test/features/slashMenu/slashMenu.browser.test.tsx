import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../openEditor';

test('기본 블록을 찾아 넣는다', async () => {
  const opened = await openEditor('');
  opened.editor.focus();
  await userEvent.keyboard('/제목2');
  await expect.element(page.getByRole('option', { name: /^제목2/ }).first()).toBeVisible();
  await userEvent.keyboard('{Enter}새 제목');
  await expect.poll(opened.markdown).toBe('## 새 제목\n');
});

test('우리 기능의 블록도 한글과 영어로 찾는다', async () => {
  const opened = await openEditor('');
  opened.editor.focus();
  await userEvent.keyboard('/callout');
  await expect.element(page.getByRole('option', { name: /콜아웃/ })).toBeVisible();
  await userEvent.keyboard('{Enter}내용');
  await expect.poll(opened.markdown).toBe(':::callout {type="note"}\n\n내용\n\n:::\n');
});

test('Esc로 닫으면 친 글자가 남는다', async () => {
  const opened = await openEditor('');
  opened.editor.focus();
  await userEvent.keyboard('/제목');
  await expect.element(page.getByRole('option', { name: /^제목1/ }).first()).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await expect.poll(() => page.getByRole('option').elements()).toHaveLength(0);
  expect(opened.markdown()).toBe('/제목\n');
});
