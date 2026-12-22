import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('/표: 표를 넣는다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('/표{Enter}');
  await expect.poll(() => opened.container.querySelectorAll('tr').length).toBe(3);
  await userEvent.keyboard('이름{Tab}값');
  expect(opened.markdown()).toMatch(/^\| 이름 \| 값 \| +\|\n\| --- \| --- \| --- \|\n/);
});
