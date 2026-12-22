import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('체크하면 저장된다', async () => {
  const opened = await openEditor('- [ ] 글자\n');
  await userEvent.click(page.getByRole('checkbox'));
  await expect.poll(opened.markdown).toBe('- [x] 글자\n');
});
