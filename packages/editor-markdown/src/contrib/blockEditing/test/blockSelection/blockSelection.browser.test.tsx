import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('Esc로 고르고, Shift+↓로 더 골라 지운다', async () => {
  const opened = await openEditor('첫째\n\n둘째\n\n셋째\n');
  opened.cursorAfter('첫째');
  await userEvent.keyboard('{Escape}{Shift>}{ArrowDown}{/Shift}');
  await expect.poll(() => opened.container.querySelectorAll('.ProseMirror-selectednoderange').length).toBe(2);
  await userEvent.keyboard('{Backspace}');
  await expect.poll(opened.markdown).toBe('셋째\n');
});

test('글자를 고를 때의 Shift+↓는 그대로다', async () => {
  const opened = await openEditor('첫째\n\n둘째\n');
  opened.cursorAfter('첫째');
  await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
  expect(opened.container.querySelectorAll('.ProseMirror-selectednoderange')).toHaveLength(0);
});

test('Ctrl+A: 블록의 글자, 그다음 문서 전체', async () => {
  const opened = await openEditor('첫째\n\n둘째\n');
  opened.cursorAfter('첫째');
  await userEvent.keyboard('{Control>}a{/Control}');
  const { doc, selection } = opened.editor.state;
  expect(doc.textBetween(selection.from, selection.to)).toBe('첫째');
  await userEvent.keyboard('{Control>}a{/Control}{Backspace}');
  await expect.poll(opened.markdown).toBe('');
});
