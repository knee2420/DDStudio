import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { DocumentEditor } from '../../../../../src/index';
import { PropertiesView } from '../../../../../src/react';
import { openEditor } from '../../../../../test/openEditor';

const around = (editor: DocumentEditor) => <PropertiesView editor={editor} />;

test('값을 고치면 그 속성만 바뀐다', async () => {
  const opened = await openEditor('---\ntitle: 가 # 주석\ndone: false\n---\n\n본문\n', { around });
  await userEvent.click(page.getByRole('checkbox', { name: 'done' }));
  await userEvent.fill(page.getByRole('textbox', { name: 'title' }), '나');
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toBe('---\ntitle: 나 # 주석\ndone: true\n---\n\n본문\n');
});

test('맨 위에서 ---를 치면 속성이 생긴다', async () => {
  const opened = await openEditor('', { around });
  opened.editor.commands.focus();
  await userEvent.keyboard('---');
  await userEvent.fill(page.getByLabelText('속성 이름'), 'tags');
  await userEvent.keyboard('{Enter}');
  await userEvent.fill(page.getByRole('textbox', { name: 'tags' }), '하나, #둘');
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toMatch(/^---\ntags:\n {2}- 하나\n {2}- 둘\n---\n$/);
});

test('읽을 수 없는 속성은 원문을 지킨다', async () => {
  const markdown = '---\na: [\n---\n\n본문\n';
  const opened = await openEditor(markdown, { around });
  await expect.element(page.getByText(/속성을 읽을 수 없습니다/)).toBeVisible();
  expect(opened.markdown()).toBe(markdown);
});

test('속성 이름 메뉴로 이름을 바꾸고 복제하고 지운다', async () => {
  const opened = await openEditor('---\ntitle: 가\n---\n\n본문\n', { around });
  await userEvent.click(page.getByRole('button', { name: 'title' }));
  await userEvent.click(page.getByRole('menuitem', { name: '복제' }));
  await expect.poll(opened.markdown).toBe('---\ntitle: 가\ntitle (2): 가\n---\n\n본문\n');

  await userEvent.click(page.getByRole('button', { name: 'title (2)' }));
  await userEvent.click(page.getByRole('menuitem', { name: '이름 바꾸기' }));
  await userEvent.fill(page.getByRole('textbox', { name: '이름 바꾸기' }), 'subtitle');
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toBe('---\ntitle: 가\nsubtitle: 가\n---\n\n본문\n');

  await userEvent.click(page.getByRole('button', { name: 'subtitle' }));
  await userEvent.click(page.getByRole('menuitem', { name: '속성 삭제' }));
  await expect.poll(opened.markdown).toBe('---\ntitle: 가\n---\n\n본문\n');
});

test('속성 헤더를 눌러 접고 펼치며, 접힌 상태에서 Ctrl+;를 누르면 다시 펼쳐진다', async () => {
  const opened = await openEditor('---\ntitle: 가\nstate: 진행\n---\n\n본문\n', { around });
  const toggle = page.getByRole('button', { name: /^속성(?:\s+\d+)?$/ });
  await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect.element(page.getByRole('textbox', { name: 'title' })).toBeVisible();

  await userEvent.click(toggle);
  await expect.element(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect.element(page.getByText('2', { exact: true })).toBeVisible();
  expect(page.getByRole('textbox', { name: 'title' }).elements()).toHaveLength(0);

  // 접힌 상태에서 Ctrl+;로 새 속성을 넣으면 자동으로 펼쳐진다
  opened.editor.commands.focus();
  await userEvent.keyboard('{Control>};{/Control}');
  await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect.element(page.getByLabelText('속성 이름')).toBeVisible();
});
