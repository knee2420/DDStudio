import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('제목을 모아 보여 주고, 고치면 따라 바뀐다', async () => {
  const opened = await openEditor(':::toc :::\n\n# 처음\n\n## 준비\n');
  await expect.element(page.getByRole('button', { name: '준비' })).toBeVisible();
  opened.cursorAfter('준비');
  await userEvent.keyboard('물');
  await expect.element(page.getByRole('button', { name: '준비물' })).toBeVisible();
});

test('누르면 그 제목으로 간다', async () => {
  const opened = await openEditor(':::toc :::\n\n# 처음\n\n## 준비\n');
  await userEvent.click(page.getByRole('button', { name: '준비' }));
  expect(opened.editor.state.selection.$from.parent.textContent).toBe('준비');
});
