import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { participant } from '../../../../../dev/linkDocuments';
import { openEditor } from '../../../../../test/openEditor';

test('제안 모드에서 고친 것은 제안이 되고, 카드에서 거절한다', async () => {
  const opened = await openEditor('하나 둘\n');
  opened.editor.commands.setSuggesting(true);
  opened.cursorAfter('둘');
  await userEvent.keyboard('!');
  await expect.poll(opened.markdown).toBe('하나 둘{++!++}\n');
  await userEvent.click(page.getByRole('button', { name: '거절' }));
  await expect.poll(opened.markdown).toBe('하나 둘\n');
});

test('제안 모드에서 Enter로 문단을 나눠도 문서가 깨지지 않는다', async () => {
  const opened = await openEditor('- 하나 둘\n');
  opened.editor.commands.setSuggesting(true);
  opened.cursorAfter('하나');
  await userEvent.keyboard('{Enter}');
  opened.editor.state.doc.check();
  opened.editor.commands.rejectAllSuggestions();
  await expect.poll(opened.markdown).toBe('- 하나 둘\n');
});

test('함께 고칠 때는 카드에 만든 이의 이름이 나온다', async () => {
  const opened = await openEditor('하나 둘\n', { collaboration: participant('에이전트', '#6a00f5') });
  opened.editor.commands.setSuggesting(true);
  opened.cursorAfter('둘');
  await userEvent.keyboard('!');
  await expect.element(page.getByText('에이전트', { exact: true })).toBeVisible();
  expect(opened.markdown()).toBe('하나 둘{++!++}\n');
});
