import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('@내일 09:00: 리마인더가 된다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('@내일 09:00');
  await expect.element(page.getByRole('option', { name: /내일/ })).toBeVisible();
  await userEvent.keyboard('{Enter}');
  const day = new Date();
  day.setDate(day.getDate() + 1);
  const date = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
  await expect.poll(opened.markdown).toBe(`[date date="${date}" time="09:00"]\n`);
});
