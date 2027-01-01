import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('종류와 제목을 고친다', async () => {
  const opened = await openEditor(':::callout {type="note"}\n\n글자\n\n:::\n');
  await page.getByRole('combobox', { name: '콜아웃' }).click();
  await page.getByRole('option', { name: '주의' }).click();
  await userEvent.fill(page.getByLabelText('콜아웃 제목'), '조심');
  await expect.poll(opened.markdown).toBe(':::callout {type="warning" title="조심"}\n\n글자\n\n:::\n');
});

test('[!tip]과 띄어쓰기를 치면 콜아웃이 된다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('[[!tip] 글자');
  await expect.poll(opened.markdown).toBe(':::callout {type="tip"}\n\n글자\n\n:::\n');
});
