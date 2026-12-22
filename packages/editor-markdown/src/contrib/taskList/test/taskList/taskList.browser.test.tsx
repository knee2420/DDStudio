import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('체크하면 저장된다', async () => {
  const opened = await openEditor('- [ ] 글자\n');
  await userEvent.click(page.getByRole('checkbox'));
  await expect.poll(opened.markdown).toBe('- [x] 글자\n');
});

test('Ctrl+Enter: 커서가 있는 할 일만 바뀐다', async () => {
  const opened = await openEditor('- [ ] 바깥\n  - [ ] 안쪽\n');
  opened.cursorAfter('안쪽');
  await userEvent.keyboard('{Control>}{Enter}{/Control}');
  await expect.poll(opened.markdown).toBe('- [ ] 바깥\n  - [x] 안쪽\n');
});
