import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { openEditor } from '../../openEditor';

test('Ctrl+Shift+↓: 고른 블록 둘을 함께 옮긴다', async () => {
  const opened = await openEditor('첫째\n\n둘째\n\n셋째\n');
  opened.editor.focus();
  opened.editor.setSelection(opened.editor.document[0], opened.editor.document[1]);
  await userEvent.keyboard('{Control>}{Shift>}{ArrowDown}{/Shift}{/Control}');
  await expect.poll(opened.markdown).toBe('셋째\n\n첫째\n\n둘째\n');
});
