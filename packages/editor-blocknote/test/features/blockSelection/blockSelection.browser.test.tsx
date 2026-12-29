import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { clearPickedBlocks, KEEP_SELECTION, readBlockRuns, readPickedBlocks, watchPickedBlocks } from '../../../src/react';
import { openEditor } from '../../openEditor';

test('여러 블록에 걸쳐 고르고 지운다', async () => {
  const opened = await openEditor('첫째\n\n둘째\n\n셋째\n');
  opened.editor.focus();
  const [first, second] = opened.editor.document;
  opened.editor.setSelection(first, second);
  expect(opened.editor.getSelection()?.blocks.map(({ id }) => id)).toEqual([first.id, second.id]);
  await userEvent.keyboard('{Backspace}');
  await expect.poll(() => opened.markdown().trim()).toBe('셋째');
});

test('이미지는 눌러서 블록째 고르고 지운다', async () => {
  const opened = await openEditor('위\n\n![그림](data:image/gif;base64,R0lGODlhAQABAAAAACw=)\n\n아래\n');
  opened.editor.focus();
  opened.editor.setTextCursorPosition(opened.editor.document[1]);
  await userEvent.keyboard('{Backspace}');
  await expect.poll(opened.markdown).not.toContain('그림');
});

/** 본문 왼쪽 여백의 맨 위에서 target까지 끌어 count개를 고른다 */
async function pickTo(opened: Awaited<ReturnType<typeof openEditor>>, target: Element, count: number): Promise<void> {
  opened.container.style.paddingInlineStart = '200px';
  await userEvent.dragAndDrop(opened.container, target, { sourcePosition: { x: 100, y: 10 }, targetPosition: { x: 20, y: 12 }, steps: 5 });
  await expect.poll(() => opened.container.querySelectorAll('[data-block-selected]').length).toBe(count);
}

test('여백에서 끌어 고른 것은 손잡이를 눌러도 남고, 차례대로 복제한다', async () => {
  const opened = await openEditor('하나\n\n둘\n\n셋\n');
  await pickTo(opened, page.getByText('둘').element(), 2);
  await userEvent.hover(page.getByText('둘'));
  await userEvent.click(page.getByRole('button', { name: '블록 메뉴 열기' }));
  expect(opened.container.querySelectorAll('[data-block-selected]')).toHaveLength(2);
  await userEvent.click(page.getByRole('menuitem', { name: '복제' }));
  await expect.poll(opened.markdown).toBe('하나\n\n둘\n\n하나\n\n둘\n\n셋\n');
  opened.editor.undo();
  await expect.poll(opened.markdown).toBe('하나\n\n둘\n\n셋\n');
});

test('고른 블록을 잘라내면 우리 표기 그대로 담긴다', async () => {
  const markdown = ':::callout\n\n알림\n\n:::\n\n:::columns\n\n:::column\n\n왼쪽\n\n:::\n\n:::column\n\n오른쪽\n\n:::\n\n:::\n\n끝\n';
  const opened = await openEditor(markdown);
  const saved = opened.markdown();
  await pickTo(opened, page.getByText('왼쪽', { exact: true }).element(), 2);
  const clipboardData = new DataTransfer();
  opened.editor.view.dom.dispatchEvent(new ClipboardEvent('cut', { clipboardData, bubbles: true, cancelable: true }));
  expect(opened.markdown()).toBe('끝\n');
  expect(`${clipboardData.getData('text/plain').trim()}\n\n끝\n`).toBe(saved);
});

test('여백에서 끌어 고른 블록은 Ctrl+X로 잘라낸다', async () => {
  const opened = await openEditor('하나\n\n둘\n\n셋\n');
  await pickTo(opened, page.getByText('둘').element(), 2);
  await userEvent.keyboard('{Control>}x{/Control}');
  await expect.poll(opened.markdown).toBe('셋\n');
});

test('다른 문서를 넣은 글에서도 여백에서 끌어 고른다. 넣은 문서는 통째로 고른다', async () => {
  const opened = await openEditor('하나\n\n:::documentEmbed {target="인물 소개"} :::\n\n:::syncedBlock {target="여행 계획" block="plan"} :::\n\n끝\n');
  await expect.element(page.getByText('주인공은 말이 적다.')).toBeVisible();
  await expect.element(page.getByText('첫날은 쉬고 둘째 날에 움직인다.')).toBeVisible();
  await pickTo(opened, page.getByText('첫날은 쉬고 둘째 날에 움직인다.').element(), 3);
  expect(document.querySelectorAll('.dd-editor-marquee')).toHaveLength(0);
  await userEvent.keyboard('{Backspace}');
  await expect.poll(opened.markdown).toBe('끝\n');
});

test('고른 블록은 종류와 상관없이 모두 강조하고, 동기화 원본은 틀째 고른다', async () => {
  const markdown =
    '글\n\n:::callout {type="note"}\n\n알림\n\n:::\n\n$$\nx\n$$\n\n<details>\n<summary>토글</summary>\n\n안\n\n</details>\n\n:::bookmark {url="https://example.com" title="사이트"} :::\n\n:::syncedSource {#one}\n\n원본\n\n:::\n\n:::syncedBlock {target="여행 계획" block="plan"} :::\n\n마지막\n\n끝\n';
  const opened = await openEditor(markdown);
  await expect.element(page.getByText('첫날은 쉬고 둘째 날에 움직인다.')).toBeVisible();
  await pickTo(opened, page.getByText('마지막').element(), 8);
  const color = getComputedStyle(opened.container.querySelector('.bn-container, .dd-editor')!).getPropertyValue('--dd-block-selected');
  expect(color).not.toBe('');
  const plain = [...opened.container.querySelectorAll('[data-block-selected]')].filter((block) => {
    const isPainted = (element: Element) => getComputedStyle(element).boxShadow.includes('inset');
    return !isPainted(block) && ![...block.querySelectorAll('.bn-block-content, .dd-callout, .dd-synced-source')].some(isPainted);
  });
  expect(plain.map((block) => block.outerHTML.slice(0, 600))).toEqual([]);
  await userEvent.keyboard('{Backspace}');
  await expect.poll(opened.markdown).toBe('끝\n');
});

test('고른 블록을 앱이 알 수 있다. 말을 쓰는 칸을 눌러도 남고, 다른 곳을 누르면 풀린다', async () => {
  const opened = await openEditor('하나\n\n둘\n\n셋\n');
  let told = 0;
  const stop = watchPickedBlocks(opened.editor, () => (told += 1));
  await pickTo(opened, page.getByText('둘').element(), 2);
  expect(told).toBeGreaterThan(0);
  const [composer, other] = [document.createElement('textarea'), document.createElement('button')];
  composer.setAttribute(KEEP_SELECTION, '');
  document.body.append(composer, other);
  composer.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  expect(readPickedBlocks(opened.editor)).toHaveLength(2);
  other.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  await expect.poll(() => readPickedBlocks(opened.editor)).toEqual([]);
  const before = told;
  stop();
  clearPickedBlocks(opened.editor);
  expect(told).toBe(before);
  composer.remove();
  other.remove();
});

test('이어진 블록끼리 묶어 읽고, 같은 글이면 몇 번째인지 안다', async () => {
  const opened = await openEditor('같은 글\n\n둘\n\n같은 글\n\n끝\n');
  const ids = opened.editor.document.map(({ id }) => id);
  const runs = readBlockRuns(opened.editor, [ids[0]!, ids[2]!, ids[3]!]);
  expect(runs.map(({ markdown, text, nth }) => ({ markdown, text, nth }))).toEqual([
    { markdown: '같은 글', text: '같은 글', nth: 1 },
    { markdown: '같은 글\n\n끝', text: '같은 글\n끝', nth: 2 },
  ]);
  expect(readBlockRuns(opened.editor, ['없는 블록'])).toEqual([]);
});
