import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../openEditor';

test('글자를 고르면 뜨는 메뉴에서 여러 번 바꾼다', async () => {
  const opened = await openEditor('글자\n');
  const turnInto = async (from: string, to: string) => {
    opened.select('글자');
    await userEvent.click(page.getByRole('toolbar').getByRole('button', { name: from, exact: true }));
    await userEvent.click(page.getByRole('option', { name: to, exact: true }).or(page.getByRole('menuitem', { name: to, exact: true })).or(page.getByRole('menuitemcheckbox', { name: to, exact: true })));
  };
  await turnInto('본문', '제목2');
  await expect.poll(opened.markdown).toBe('## 글자\n');
  await turnInto('제목2', '콜아웃');
  await expect.poll(opened.markdown).toBe(':::callout {type="note"}\n\n글자\n\n:::\n');
});

test('제목 맨 앞에서 Backspace: 본문이 된다', async () => {
  const opened = await openEditor('위\n\n### 글자\n');
  opened.editor.focus();
  opened.editor.setTextCursorPosition(opened.editor.document[1], 'start');
  await userEvent.keyboard('{Backspace}');
  await expect.poll(opened.markdown).toBe('위\n\n글자\n');
});
