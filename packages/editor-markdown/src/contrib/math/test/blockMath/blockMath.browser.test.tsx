import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

const box = (container: HTMLElement) => container.querySelector('textarea');

test('/수식 블록: 적는 대로 그리고, 닫으면 아래에서 이어 쓴다', async () => {
  const opened = await openEditor('글\n');
  opened.cursorAfter('글');
  await userEvent.keyboard('{Enter}/수식 블록{Enter}');
  await expect.poll(() => document.activeElement === box(opened.container)).toBe(true);
  await userEvent.keyboard('a{Enter}+b');
  await expect.poll(() => opened.container.querySelector('.katex-display')).not.toBeNull();
  await userEvent.keyboard('{Escape}다음');
  await expect.poll(opened.markdown).toBe('글\n\n$$\na\n+b\n$$\n\n다음\n');
});

test('$$를 치고 한 칸 띄우면 수식 블록이 된다', async () => {
  const opened = await openEditor('');
  opened.editor.view.focus();
  await userEvent.keyboard('$$ ');
  await expect.poll(() => document.activeElement === box(opened.container)).toBe(true);
  await userEvent.keyboard('x');
  await expect.poll(opened.markdown).toBe('$$\nx\n$$\n');
});

test('읽을 수 없는 수식은 글자를 보여 주고 그대로 저장한다', async () => {
  const markdown = '$$\n\\frac{a}{\n$$\n';
  const opened = await openEditor(markdown);
  expect(opened.container.querySelector('.dd-source-error')?.textContent).toContain('\\frac{a}{');
  expect(opened.markdown()).toBe(markdown);
});

test('읽기 전용이면 눌러도 열리지 않는다', async () => {
  const opened = await openEditor('$$\nx\n$$\n', { editable: false });
  await userEvent.click(opened.container.querySelector<HTMLElement>('.katex')!);
  expect(box(opened.container)).toBeNull();
});
