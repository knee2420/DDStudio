import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { linkDocuments, participant } from '../../../../../dev/linkDocuments';
import { contribExtensions, createEditor } from '../../../../index';
import { openEditor } from '../../../../../test/openEditor';

test('Esc로 고르고, Shift+↓로 더 골라 지운다', async () => {
  const opened = await openEditor('첫째\n\n둘째\n\n셋째\n');
  opened.cursorAfter('첫째');
  await userEvent.keyboard('{Escape}{Shift>}{ArrowDown}{/Shift}');
  await expect.poll(() => opened.container.querySelectorAll('.dd-selected-block').length).toBe(2);
  await userEvent.keyboard('{Backspace}');
  await expect.poll(opened.markdown).toBe('셋째\n');
});

test('글자를 고를 때의 Shift+↓는 그대로다', async () => {
  const opened = await openEditor('첫째\n\n둘째\n');
  opened.cursorAfter('첫째');
  await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
  expect(opened.container.querySelectorAll('.dd-selected-block')).toHaveLength(0);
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

/** 고른 블록의 첫 줄 글자들 */
const chosen = (container: HTMLElement) =>
  [...container.querySelectorAll('.dd-selected-block')].map((block) => (block.matches('p, h2') ? block : block.querySelector('p')!).textContent);

test('목록의 마지막 할 일과 그 아래 제목을 함께 고른다', async () => {
  const opened = await openEditor('- [ ] 하나\n- [ ] 둘\n\n## 제목\n\n끝\n');
  opened.cursorAfter('둘');
  await userEvent.keyboard('{Escape}{Shift>}{ArrowDown}{/Shift}');
  await expect.poll(() => chosen(opened.container)).toEqual(['둘', '제목']);
  await userEvent.keyboard('{Backspace}');
  await expect.poll(opened.markdown).toBe('- [ ] 하나\n\n끝\n');
});

test('↑ ↓는 하위 항목까지 보이는 순서로 간다. 항목을 고르면 하위 항목이 딸려 온다', async () => {
  const opened = await openEditor('- 하나\n  - 하위\n- 둘\n');
  opened.cursorAfter('하나');
  await userEvent.keyboard('{Escape}{ArrowDown}');
  await expect.poll(() => chosen(opened.container)).toEqual(['하위']);
  await userEvent.keyboard('{ArrowDown}');
  await expect.poll(() => chosen(opened.container)).toEqual(['둘']);
  await userEvent.keyboard('{ArrowUp}{ArrowUp}{Backspace}');
  await expect.poll(opened.markdown).toBe('- 둘\n');
});

test('더 고른 뒤 반대쪽을 누르면 하나씩 덜 고른다', async () => {
  const opened = await openEditor('하나\n\n둘\n\n셋\n');
  opened.cursorAfter('셋');
  await userEvent.keyboard('{Escape}{Shift>}{ArrowUp}{ArrowUp}{/Shift}');
  await expect.poll(() => chosen(opened.container)).toEqual(['하나', '둘', '셋']);
  await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
  await expect.poll(() => chosen(opened.container)).toEqual(['둘', '셋']);
});

test('여백에서 끌면 목록의 가운데부터 아래 문단까지 고른다', async () => {
  const opened = await openEditor('- 하나\n- 둘\n\n문단\n\n끝\n');
  const { dom } = opened.editor.view;
  const heightOf = (text: string) => {
    const box = page.getByText(text, { exact: true }).element().getBoundingClientRect();
    return box.top + box.height / 2;
  };
  const mouse = (type: string, clientY: number) => dom.dispatchEvent(new MouseEvent(type, { clientX: 2, clientY, button: 0, bubbles: true, cancelable: true }));
  mouse('mousedown', heightOf('둘'));
  mouse('mousemove', heightOf('문단'));
  mouse('mouseup', heightOf('문단'));
  await expect.poll(() => chosen(opened.container)).toEqual(['둘', '문단']);
});

test('한 줄에 혼자 있는 이미지는 블록째 지운다. 문장 안의 이미지는 이미지만 지운다', async () => {
  const image = '![그림](data:image/gif;base64,R0lGODlhAQABAAAAACw=)';
  const remove = async (markdown: string) => {
    const opened = await openEditor(markdown);
    let at = 0;
    opened.editor.state.doc.descendants((node, pos) => void (node.type.name === 'image' && (at = pos)));
    opened.editor.view.focus();
    opened.editor.commands.setNodeSelection(at);
    await userEvent.keyboard('{Backspace}');
    return opened;
  };
  const alone = await remove(`위\n\n${image}\n\n아래\n`);
  await expect.poll(alone.markdown).toBe('위\n\n아래\n');
  const inside = await remove(`앞${image}뒤\n`);
  await expect.poll(inside.markdown).toBe('앞뒤\n');
});

test('함께 고치는 사람이 앞에 글을 넣어도 고른 블록이 그대로다', async () => {
  const [me, other] = [participant('나', '#1a7f3c'), participant('팀원', '#6a00f5')];
  const mine = await openEditor('- 하나\n- 둘\n\n문단\n', { collaboration: me });
  linkDocuments(me, other);
  const theirs = createEditor({ markdown: '', extensions: contribExtensions(), collaboration: other });
  mine.cursorAfter('둘');
  await userEvent.keyboard('{Escape}{Shift>}{ArrowDown}{/Shift}');
  await expect.poll(() => chosen(mine.container)).toEqual(['둘', '문단']);
  theirs.commands.insertContentAt(0, { type: 'paragraph', content: [{ type: 'text', text: '새 글' }] });
  await expect.poll(mine.markdown).toContain('새 글');
  expect(chosen(mine.container)).toEqual(['둘', '문단']);
  theirs.destroy();
});
