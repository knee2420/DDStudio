import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { findRanges, getInlineSuggestion, readMarkdown, readSelectedRange, readWritingPlace, watchWriting } from '../../../../../src/index';
import { openEditor } from '../../../../../test/openEditor';

const ghost = (container: HTMLElement) => container.querySelector('.dd-inline-suggestion')?.textContent ?? null;

test('회색으로 보이지만 문서에는 없고, Tab으로 넣고, 되돌리기 한 번으로 뺀다', async () => {
  const { editor, container, cursorAfter, markdown } = await openEditor('봄 매출이\n');
  cursorAfter('매출이');
  expect(editor.commands.showInlineSuggestion(' **조금** 늘었다.')).toBe(true);
  expect(ghost(container)).toBe(' **조금** 늘었다.');
  expect(markdown()).toBe('봄 매출이\n');
  await userEvent.keyboard('{Tab}');
  expect(markdown()).toBe('봄 매출이 **조금** 늘었다.\n');
  expect(ghost(container)).toBeNull();
  await userEvent.keyboard('{Control>}z{/Control}');
  expect(markdown()).toBe('봄 매출이\n');
});

test('한 마디만 받으면 나머지가 남고, 오른쪽 화살표로 마저 받는다', async () => {
  const { editor, container, cursorAfter, markdown } = await openEditor('봄\n');
  cursorAfter('봄');
  editor.commands.showInlineSuggestion(' 매출이 늘었다.');
  await userEvent.keyboard('{Control>}{ArrowRight}{/Control}');
  expect(markdown()).toBe('봄 매출이\n');
  expect(ghost(container)).toBe(' 늘었다.');
  await userEvent.keyboard('{ArrowRight}');
  expect(markdown()).toBe('봄 매출이 늘었다.\n');
});

test('같은 글자를 치면 줄어들고, 다르게 치면 사라진다', async () => {
  const { editor, container, cursorAfter } = await openEditor('fruit\n');
  cursorAfter('fruit');
  editor.commands.showInlineSuggestion('s are good');
  await userEvent.keyboard('s a');
  expect(ghost(container)).toBe('re good');
  await userEvent.keyboard('x');
  expect(ghost(container)).toBeNull();
});

test('Esc를 누르거나 커서를 옮기면 버린다', async () => {
  const { editor, container, cursorAfter } = await openEditor('하나 둘\n');
  cursorAfter('둘');
  editor.commands.showInlineSuggestion(' 셋');
  await userEvent.keyboard('{Escape}');
  expect(ghost(container)).toBeNull();
  editor.commands.showInlineSuggestion(' 셋');
  await userEvent.keyboard('{ArrowLeft}');
  await expect.poll(() => getInlineSuggestion(editor)).toBeNull();
});

test('여러 문단이면 문단으로 나눠 넣는다', async () => {
  const { editor, cursorAfter, markdown } = await openEditor('앞\n\n뒤\n');
  cursorAfter('앞');
  editor.commands.showInlineSuggestion('- 하나\n- 둘');
  editor.commands.acceptInlineSuggestion();
  expect(markdown()).toBe('앞\n\n- 하나\n- 둘\n\n뒤\n');
});

test('커서 앞뒤의 글과 든 제목을 읽는다. 글을 고르고 있으면 읽지 않는다', async () => {
  const { editor, cursorAfter, select } = await openEditor('# 보고\n\n## 매출\n\n봄에 늘고 가을에 줄었다\n');
  cursorAfter('늘고');
  expect(readWritingPlace(editor)).toMatchObject({ heading: '매출', blockBefore: '봄에 늘고', blockAfter: ' 가을에 줄었다' });
  select('봄에');
  expect(readWritingPlace(editor)).toBeNull();
  expect(editor.commands.showInlineSuggestion('x')).toBe(false);
});

test('고른 자리를 읽어 바꾼다. 블록 여럿이면 통째로 잡는다', async () => {
  const { editor, select, markdown } = await openEditor('하나 **둘** 셋\n\n- 넷\n- 다섯\n');
  select('둘');
  const inline = readSelectedRange(editor)!;
  expect(readMarkdown(editor, inline)).toBe('**둘**');
  editor.commands.replaceMarkdown({ at: inline, markdown: '2' });
  expect(markdown()).toContain('하나 2 셋');
  const { from } = findRanges(editor, { quote: '넷' })[0]!;
  const { to } = findRanges(editor, { quote: '다섯' })[0]!;
  editor.commands.setTextSelection({ from: from + 1, to: to - 1 });
  expect(readMarkdown(editor, readSelectedRange(editor)!)?.trim()).toBe('- 넷\n- 다섯');
});

test('글과 커서가 바뀌면 알린다', async () => {
  const { editor, cursorAfter } = await openEditor('하나\n');
  let count = 0;
  const stop = watchWriting(editor, () => void (count += 1));
  cursorAfter('하나');
  expect(count).toBeGreaterThan(0);
  stop();
  const before = count;
  editor.commands.insertContent('둘');
  expect(count).toBe(before);
});
