import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { FindReplacePanel } from '../../../../../src/react';
import { openEditor } from '../../../../../test/openEditor';

test('하나씩, 그리고 모두 바꾼다', async () => {
  const opened = await openEditor('사과 사과 사과\n', { around: (editor) => <FindReplacePanel editor={editor} /> });
  opened.editor.commands.focus();
  await userEvent.keyboard('{Control>}h{/Control}');
  await userEvent.fill(page.getByLabelText('찾기'), '사과');
  await userEvent.fill(page.getByLabelText('바꿀 내용'), '배');
  await userEvent.click(page.getByRole('button', { name: '바꾸기', exact: true }));
  await expect.poll(() => opened.markdown().match(/배/g)?.length).toBe(1);
  await userEvent.click(page.getByRole('button', { name: '모두 바꾸기' }));
  await expect.poll(opened.markdown).toBe('배 배 배\n');
});
