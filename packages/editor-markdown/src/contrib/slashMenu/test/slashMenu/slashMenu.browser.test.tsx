import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('한글과 영어로 찾아 블록을 바꾼다', async () => {
  const opened = await openEditor('글자\n');
  opened.cursorAfter('글자');
  await userEvent.keyboard(' /제목 2');
  await expect.element(page.getByRole('option', { name: '제목 2' })).toBeVisible();
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toMatch(/^## 글자 ?\n$/);

  await userEvent.keyboard('/quote{Enter}');
  await expect.poll(opened.markdown).toMatch(/^> ## 글자/);
});

test('Esc로 닫으면 친 글자가 남는다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('/제목');
  await expect.element(page.getByRole('option', { name: '제목 1' })).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await expect.element(page.getByRole('option', { name: '제목 1' })).not.toBeInTheDocument();
  expect(opened.markdown()).toBe('/제목\n');
});

test('문장 속의 /에는 뜨지 않는다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('그리고/또는');
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(page.getByRole('option').elements()).toHaveLength(0);
});
