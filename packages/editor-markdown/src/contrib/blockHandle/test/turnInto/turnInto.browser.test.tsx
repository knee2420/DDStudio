import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('⋮⋮ 메뉴에서 여러 번 바꾼다', async () => {
  const opened = await openEditor('글자\n');
  const turnInto = async (name: string) => {
    await userEvent.hover(page.getByText('글자'));
    await userEvent.click(page.getByRole('button', { name: /끌어서/ }));
    await userEvent.click(page.getByRole('listbox').getByRole('option', { name, exact: true }));
  };
  await turnInto('제목 2');
  await expect.poll(opened.markdown).toBe('## 글자\n');
  await turnInto('텍스트');
  await expect.poll(opened.markdown).toBe('글자\n');
  await turnInto('할 일');
  await expect.poll(opened.markdown).toBe('- [ ] 글자\n');
});

test('제목 맨 앞에서 Backspace: 텍스트가 된다', async () => {
  const opened = await openEditor('위\n\n### 글자\n');
  opened.cursorAfter('글자');
  await userEvent.keyboard('{Home}');
  await expect.poll(() => opened.editor.state.selection.$from.parentOffset).toBe(0);
  await userEvent.keyboard('{Backspace}');
  await expect.poll(opened.markdown).toBe('위\n\n글자\n');
});
