import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('[[문서#까지 치면 제목 목록이 뜬다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('[[[[여행 계획#준');
  await expect.element(page.getByRole('option', { name: /준비물/ })).toBeVisible();
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toBe('[wikilink target="여행 계획" heading="준비물"]\n');
});
