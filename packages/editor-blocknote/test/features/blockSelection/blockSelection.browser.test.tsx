import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { openEditor } from '../../openEditor';

test('여러 블록에 걸쳐 고르고 지운다', async () => {
  const opened = await openEditor('첫째\n\n둘째\n\n셋째\n');
  opened.editor.focus();
  const [first, second] = opened.editor.document;
  opened.editor.setSelection(first, second);
  expect(opened.editor.getSelection()?.blocks.map(({ id }) => id)).toEqual([first.id, second.id]);
  await userEvent.keyboard('{Backspace}');
  await expect.poll(() => opened.markdown().trim()).toBe('셋째');
});

test('이미지는 눌러서 블록째 고르고 지운다', async () => {
  const opened = await openEditor('위\n\n![그림](data:image/gif;base64,R0lGODlhAQABAAAAACw=)\n\n아래\n');
  opened.editor.focus();
  opened.editor.setTextCursorPosition(opened.editor.document[1]);
  await userEvent.keyboard('{Backspace}');
  await expect.poll(opened.markdown).not.toContain('그림');
});
