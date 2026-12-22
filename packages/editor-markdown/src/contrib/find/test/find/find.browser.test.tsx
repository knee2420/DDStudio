import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { FindReplacePanel } from '../../../../../src/react';
import { openEditor } from '../../../../../test/openEditor';

test('찾은 개수를 보여 주고, Enter로 다음으로 간다', async () => {
  const opened = await openEditor('사과 배 사과\n\n사과\n', { around: (editor) => <FindReplacePanel editor={editor} /> });
  opened.cursorAfter('배');
  await userEvent.keyboard('{Control>}f{/Control}');
  await userEvent.fill(page.getByLabelText('찾기'), '사과');
  await expect.element(page.getByText('1/3')).toBeVisible();
  await userEvent.keyboard('{Enter}');
  await expect.element(page.getByText('2/3')).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await expect.poll(() => opened.container.querySelectorAll('.find-and-replace-result').length).toBe(0);
});
