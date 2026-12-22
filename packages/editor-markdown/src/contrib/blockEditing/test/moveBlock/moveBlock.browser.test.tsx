import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('Ctrl+Shift+↓: 고른 블록 둘을 함께 옮긴다', async () => {
  const opened = await openEditor('첫째\n\n둘째\n\n셋째\n');
  opened.cursorAfter('첫째');
  await userEvent.keyboard('{Escape}{Shift>}{ArrowDown}{/Shift}{Control>}{Shift>}{ArrowDown}{/Shift}{/Control}');
  await expect.poll(opened.markdown).toBe('셋째\n\n첫째\n\n둘째\n');
});
