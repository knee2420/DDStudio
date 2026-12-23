import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

const box = (container: HTMLElement) => container.querySelector('textarea');

test('KaTeX로 그리고, 눌러서 고친다', async () => {
  const opened = await openEditor('넓이 $r$ 이다\n');
  const drawn = opened.container.querySelector<HTMLElement>('.dd-source-result .katex')!;
  await userEvent.click(drawn);
  await expect.poll(() => document.activeElement === box(opened.container)).toBe(true);
  // 노드를 고른 동안에도 커서가 보인다
  expect(getComputedStyle(box(opened.container)!).caretColor).not.toBe('rgba(0, 0, 0, 0)');
  await userEvent.keyboard('^2');
  await expect.poll(opened.markdown).toBe('넓이 $r^2$ 이다\n');
  expect(opened.container.querySelector('.katex msup')).not.toBeNull();
  await userEvent.keyboard('{Enter}넓');
  await expect.poll(opened.markdown).toBe('넓이 $r^2$넓 이다\n');
  expect(box(opened.container)).toBeNull();
});

test('/수식: 넣자마자 적고, 비워 두고 닫으면 없어진다', async () => {
  const opened = await openEditor('글\n');
  opened.cursorAfter('글');
  await userEvent.keyboard(' /수식{Enter}');
  await expect.poll(() => document.activeElement === box(opened.container)).toBe(true);
  await userEvent.keyboard('{Escape}');
  await expect.poll(() => opened.editor.state.doc.firstChild!.childCount).toBe(1);
  opened.editor.commands.setInlineMath();
  await expect.poll(() => document.activeElement === box(opened.container)).toBe(true);
  await userEvent.keyboard('x+1{Enter}');
  await expect.poll(opened.markdown).toBe('글 $x+1$\n');
});

test('글자를 고르고 단축키를 누르면 수식이 된다. 고른 채 Enter로 연다', async () => {
  const opened = await openEditor('값 x_1 이다\n');
  opened.select('x_1');
  await userEvent.keyboard('{Control>}{Shift>}e{/Shift}{/Control}');
  await expect.poll(opened.markdown).toBe('값 $x_1$ 이다\n');
  expect(box(opened.container)).toBeNull();
  await userEvent.keyboard('{Enter}');
  await expect.poll(() => box(opened.container)?.value).toBe('x_1');
});

test('$$수식$$을 치면 수식이 된다', async () => {
  const opened = await openEditor('글\n');
  opened.cursorAfter('글');
  await userEvent.keyboard(' $$a+b$$');
  await expect.poll(opened.markdown).toBe('글 $a+b$\n');
});

test('제안 모드에서 고치면 옛 수식과 새 수식이 하나씩만 남는다', async () => {
  const opened = await openEditor('값 $x$ 끝\n');
  opened.editor.commands.setSuggesting(true);
  await userEvent.click(opened.container.querySelector<HTMLElement>('.katex')!);
  await expect.poll(() => document.activeElement === box(opened.container)).toBe(true);
  await userEvent.keyboard('{End}+12');
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toMatch(/^값 (\{--\$x\$--\}\{\+\+\$x\+12\$\+\+\}|\{\+\+\$x\+12\$\+\+\}\{--\$x\$--\}) 끝\n$/);
});
