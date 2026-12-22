import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

const tags = (container: HTMLElement) => [...container.querySelectorAll('.dd-hashtag')].map((tag) => tag.textContent);

test('#글자와 띄어쓰기를 치면 태그가 된다. 숫자만으로는 되지 않는다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('#123 글#아님 #여행/일본 ');
  await expect.poll(() => tags(opened.container)).toEqual(['#여행/일본']);
});

test('누르면 앱에 태그 열기를 부탁한다', async () => {
  const opened = await openEditor('글 [tag name="여행"] 글\n');
  await userEvent.click(page.getByText('#여행'));
  expect(opened.services.calls).toEqual(['태그 열기: 여행']);
});

test('#과 글자를 치면 태그 목록이 뜬다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('#회');
  await expect.element(page.getByRole('option', { name: '#회의' })).toBeVisible();
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toMatch(/^\[tag name="회의"\]\s*$/);
});

test('태그가 된 바로 뒤에 Backspace를 누르면 친 글자로 돌아온다', async () => {
  const opened = await openEditor('앞\n');
  opened.cursorAfter('앞');
  await userEvent.keyboard(' #없던태그 ');
  await expect.poll(() => tags(opened.container)).toEqual(['#없던태그']);
  expect(opened.editor.state.doc.textContent).toBe('앞  ');
  await userEvent.keyboard('{Backspace}');
  await expect.poll(() => opened.editor.state.doc.textContent).toBe('앞 #없던태그 ');
});
