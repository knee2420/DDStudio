import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { editMarkdown } from '../../../../../test/editMarkdown';
import { openEditor } from '../../../../../test/openEditor';

test('헤더 열을 켠다. 저장하고 다시 열어도 같다', async () => {
  const opened = await openEditor('| a | b |\n| --- | --- |\n| c | d |\n');
  opened.cursorAfter('d');
  await userEvent.click(page.getByRole('button', { name: '헤더 열' }));
  await expect.poll(() => opened.container.querySelectorAll('tr:last-child th').length).toBe(1);
  const saved = opened.markdown();
  expect(saved).toMatch(/^<table>/);
  expect(editMarkdown(saved, () => {})).toBe(saved);
});
