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
