import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { sampleServices } from '../../../dev/sampleServices';
import { dropMarkdownAt, showDropAt } from '../../../src/react';
import { openEditor } from '../../openEditor';

type Opened = Awaited<ReturnType<typeof openEditor>>;
interface At {
  /** 줄의 위에서 몇 번째 (0~1) */
  y: number;
  /** 글이 시작하는 곳에서. 음수면 왼쪽 */
  x?: number;
  /** 줄의 오른쪽 끝에서 */
  right?: number;
  alt?: boolean;
}
const rowOf = ({ container }: Opened, text: string) => {
  const inline = [...container.querySelectorAll<HTMLElement>('.bn-inline-content')].filter((element) => element.textContent === text).at(-1)!;
  return { inline, content: inline.closest('.bn-block-content')! };
};
const pointOn = (opened: Opened, text: string, { x = 4, y, right }: At) => {
  const { inline, content } = rowOf(opened, text);
  const [a, b] = [inline.getBoundingClientRect(), content.getBoundingClientRect()];
  return { x: right === undefined ? a.left + x : b.right - right, y: b.top + b.height * y };
};
const line = () => document.querySelector<HTMLElement>('.dd-drop-line');
const fire = (target: Element, type: string, dataTransfer: DataTransfer, { x, y }: { x: number; y: number }, altKey = false) => {
  const event = new DragEvent(type, { dataTransfer, clientX: x, clientY: y, altKey, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};
/** 손잡이를 잡아 그 점까지 끈다. 놓지는 않는다 */
async function lift(opened: Opened, from: string) {
  await userEvent.hover(rowOf(opened, from).inline);
  const handle = page.getByRole('button', { name: '블록 메뉴 열기' });
  await expect.element(handle).toBeVisible();
  const data = new DataTransfer();
  fire(handle.element(), 'dragstart', data, { x: 0, y: 0 });
  await new Promise((resolve) => setTimeout(resolve, 5));
  return data;
}
async function drag(opened: Opened, from: string, to: string, at: At, into: Opened = opened) {
  const data = await lift(opened, from);
  const point = pointOn(into, to, at);
  const target = document.elementFromPoint(point.x, point.y) ?? into.container;
  fire(target, 'dragover', data, point, at.alt);
  const isShown = line() !== null;
  fire(target, 'drop', data, point, at.alt);
  expect(line()).toBeNull();
  expect(document.querySelector('[data-dragging]')).toBeNull();
  return isShown;
}
const FOUR = '가 글\n\n나 글\n\n다 글\n\n라 글\n';
const COLUMNS = '위 글\n\n:::columns\n\n:::column\n\n왼쪽 글\n\n:::\n\n:::column\n\n오른쪽 글\n\n:::\n\n:::\n\n아래 글\n';

test.each([
  // 가로 어디든 위아래로만 정한다. 전에는 글자의 왼쪽 절반이면 늘 위였다
  [{ y: 0.9, x: -20 }, '나 글\n\n가 글\n\n다 글\n\n라 글\n'],
  [{ y: 0.9, x: 2 }, '나 글\n\n가 글\n\n다 글\n\n라 글\n'],
  [{ y: 0.9, x: 200 }, '나 글\n\n가 글\n\n다 글\n\n라 글\n'],
])('바로 아랫줄의 아래쪽에 놓으면 그 아래로 간다: %o', async (at, expected) => {
  const opened = await openEditor(FOUR);
  expect(await drag(opened, '가 글', '나 글', at)).toBe(true);
  expect(opened.markdown()).toBe(expected);
});

test('줄의 위쪽 절반이면 위로 간다. 되돌리기 한 번으로 돌아온다', async () => {
  const opened = await openEditor(FOUR);
  await drag(opened, '라 글', '나 글', { y: 0.2, x: 200 });
  expect(opened.markdown()).toBe('가 글\n\n라 글\n\n나 글\n\n다 글\n');
  opened.editor.undo();
  expect(opened.markdown()).toBe(FOUR);
});

test('여러 줄 문단도 높이의 절반으로 정한다', async () => {
  const long = '여러 줄로 이어지는 글이다 '.repeat(30).trim();
  const opened = await openEditor(`가 글\n\n${long}\n\n끝 글\n`);
  await drag(opened, '끝 글', long, { y: 0.4, x: 300 });
  expect(opened.markdown()).toBe(`가 글\n\n끝 글\n\n${long}\n`);
});

test('놓아도 그대로인 자리와 자기 자신에는 선이 없다', async () => {
  const opened = await openEditor(FOUR);
  expect(await drag(opened, '나 글', '가 글', { y: 0.9 })).toBe(false);
  expect(await drag(opened, '나 글', '다 글', { y: 0.1 })).toBe(false);
  expect(await drag(opened, '나 글', '나 글', { y: 0.9 })).toBe(false);
  expect(opened.markdown()).toBe(FOUR);
});

test('끄는 블록은 흐려지고, 놓지 않고 끝내면 그대로다', async () => {
  const opened = await openEditor(FOUR);
  const data = await lift(opened, '나 글');
  expect(document.querySelector('[data-dragging="true"]')!.textContent).toBe('나 글');
  expect(data.getData('text/plain')).toBe('나 글');
  fire(document.body, 'dragend', data, { x: 0, y: 0 });
  expect(document.querySelector('[data-dragging]')).toBeNull();
  expect(opened.markdown()).toBe(FOUR);
});

test('Alt를 누르면 두고 하나 더 만든다', async () => {
  const opened = await openEditor(FOUR);
  await drag(opened, '가 글', '다 글', { y: 0.9, alt: true });
  expect(opened.markdown()).toBe('가 글\n\n나 글\n\n다 글\n\n가 글\n\n라 글\n');
  const ids = opened.editor.document.map(({ id }) => id);
  expect(new Set(ids).size).toBe(ids.length);
});

test('글자를 여러 블록에 걸쳐 골랐으면 함께 옮기고, 옮긴 것을 고른 채로 둔다', async () => {
  const opened = await openEditor(FOUR);
  const ids = opened.editor.document.slice(0, 2).map(({ id }) => id);
  opened.editor.setSelection(ids[0]!, ids[1]!);
  await drag(opened, '나 글', '라 글', { y: 0.9 });
  expect(opened.markdown()).toBe('다 글\n\n라 글\n\n가 글\n\n나 글\n');
  expect([...opened.container.querySelectorAll<HTMLElement>('[data-block-selected="true"]')].map(({ dataset }) => dataset['id'])).toEqual(ids);
});

test('목록: 오른쪽에 놓으면 하위로 들어가고, 왼쪽으로 빼면 부모의 아래다', async () => {
  const opened = await openEditor('- 하나\n- 둘\n- 셋\n');
  await drag(opened, '셋', '하나', { y: 0.9, x: 80 });
  expect(opened.markdown()).toBe('- 하나\n  - 셋\n- 둘\n');
  await drag(opened, '둘', '셋', { y: 0.9, x: 4 });
  expect(opened.markdown()).toBe('- 하나\n  - 셋\n  - 둘\n');
  await drag(opened, '셋', '둘', { y: 0.9, x: -80 });
  expect(opened.markdown()).toBe('- 하나\n  - 둘\n- 셋\n');
});

test('부모를 자기 하위에는 놓지 못한다', async () => {
  const opened = await openEditor('- 부모\n  - 자식\n- 이웃\n');
  expect(await drag(opened, '부모', '자식', { y: 0.9 })).toBe(false);
  expect(opened.markdown()).toBe('- 부모\n  - 자식\n- 이웃\n');
});

test('콜아웃과 토글: 가운데면 안, 끝이면 밖', async () => {
  const opened = await openEditor('가 글\n\n나 글\n\n<details>\n<summary>토글</summary>\n\n</details>\n\n끝 글\n');
  await drag(opened, '가 글', '토글', { y: 0.5 });
  expect(opened.markdown()).toBe('나 글\n\n<details>\n<summary>토글</summary>\n\n가 글\n\n</details>\n\n끝 글\n');
  const callout = await openEditor('다 글\n\n> [!note] 안내\n> 안 글\n\n끝 글\n');
  await drag(callout, '다 글', '안 글', { y: 0.5 });
  expect(callout.markdown()).toBe('> [!note] 안내\n> 안 글\n>\n> 다 글\n\n끝 글\n');
});

test('오른쪽 끝에 놓으면 단이 된다', async () => {
  const opened = await openEditor(FOUR);
  await drag(opened, '가 글', '다 글', { y: 0.5, right: 5 });
  expect(opened.markdown()).toBe('나 글\n\n:::columns\n\n:::column\n\n다 글\n\n:::\n\n:::column\n\n가 글\n\n:::\n\n:::\n\n라 글\n');
  opened.editor.undo();
  expect(opened.markdown()).toBe(FOUR);
});

test('단의 오른쪽 끝에 놓으면 열이 하나 더 생기고, 마지막 글을 빼면 열이 없어진다', async () => {
  const opened = await openEditor(COLUMNS);
  await drag(opened, '위 글', '오른쪽 글', { y: 0.5, right: 5 });
  expect(opened.markdown().match(/:::column\n/g)).toHaveLength(3);
  await drag(opened, '위 글', '아래 글', { y: 0.9 });
  expect(opened.markdown().match(/:::column\n/g)).toHaveLength(2);
  expect(opened.markdown()).toMatch(/아래 글\n\n위 글\n$/);
  await drag(opened, '왼쪽 글', '오른쪽 글', { y: 0.9 });
  expect(opened.markdown()).toBe('오른쪽 글\n\n왼쪽 글\n\n아래 글\n\n위 글\n');
});

test('단 안에서도 위아래로 정한다', async () => {
  const opened = await openEditor(COLUMNS);
  await drag(opened, '아래 글', '오른쪽 글', { y: 0.9 });
  expect(opened.markdown()).toContain('오른쪽 글\n\n아래 글\n\n:::');
});

test('다른 문서로 옮기고, 어느 쪽에서 되돌려도 블록이 사라지지 않는다', async () => {
  const from = await openEditor(FOUR);
  const to = await openEditor('하나 글\n\n둘 글\n');
  await drag(from, '나 글', '하나 글', { y: 0.9 }, to);
  const moved = ['가 글\n\n다 글\n\n라 글\n', '하나 글\n\n나 글\n\n둘 글\n'];
  const both = () => [from.markdown(), to.markdown()];
  expect(both()).toEqual(moved);
  to.editor.undo();
  await expect.poll(both).toEqual([FOUR, '하나 글\n\n둘 글\n']);
  to.editor.redo();
  await expect.poll(both).toEqual(moved);
  from.editor.undo();
  await expect.poll(both).toEqual([FOUR, '하나 글\n\n둘 글\n']);
});

test('옮긴 뒤 원래 문서를 더 고쳤어도, 되돌리면 제자리로 돌아온다', async () => {
  const from = await openEditor(FOUR);
  const to = await openEditor('하나 글\n');
  await drag(from, '나 글', '하나 글', { y: 0.9 }, to);
  from.cursorAfter('라 글');
  await userEvent.keyboard('!');
  to.editor.undo();
  await expect.poll(from.markdown).toBe('가 글\n\n나 글\n\n다 글\n\n라 글!\n');
  expect(to.markdown()).toBe('하나 글\n');
});

test('같은 문서를 두 칸에 열었으면 받은 쪽에서만 옮긴다', async () => {
  const services = () => ({ ...sampleServices(), currentDocument: '같은.md' });
  const one = await openEditor(FOUR, { services: services() });
  const two = await openEditor(FOUR, { services: services() });
  await drag(one, '가 글', '다 글', { y: 0.9 }, two);
  expect(two.markdown()).toBe('나 글\n\n다 글\n\n가 글\n\n라 글\n');
  expect(one.markdown()).toBe(FOUR);
});

test('앱에서 끌어 온 것: 링크는 글자 사이에, 그림은 블록 사이에, 글 아래 빈 곳이면 맨 끝에', async () => {
  const opened = await openEditor(FOUR);
  const { editor } = opened;
  const onText = pointOn(opened, '나 글', { y: 0.5, x: 200 });
  expect(showDropAt(editor, { ...onText, x: 5000 }, true)).toBe(true);
  expect(line()!.dataset['kind']).toBe('inline');
  expect(showDropAt(editor, onText, true)).toBe(true);
  expect(line()!.dataset['kind']).toBe('inline');
  dropMarkdownAt(editor, onText, '[[메모]]', true);
  expect(line()).toBeNull();
  dropMarkdownAt(editor, pointOn(opened, '가 글', { y: 0.9, x: 10 }), '---', false);
  const last = pointOn(opened, '라 글', { y: 1 });
  dropMarkdownAt(editor, { x: last.x, y: last.y + 200 }, '끝에 넣은 글', false);
  expect(opened.markdown()).toMatch(/^가 글\n\n---\n\n나 글\[\[메모\]\]\n\n다 글\n\n라 글\n\n끝에 넣은 글\n$/);
});

test('컴퓨터의 파일도 선을 보이고 그 자리에 넣는다', async () => {
  const opened = await openEditor(FOUR);
  const data = new DataTransfer();
  data.items.add(new File(['x'], 'a.png', { type: 'image/png' }));
  const point = pointOn(opened, '나 글', { y: 0.9, x: 2 });
  fire(rowOf(opened, '나 글').inline, 'dragover', data, point);
  expect(line()).not.toBeNull();
  fire(rowOf(opened, '나 글').inline, 'drop', data, point);
  await expect.poll(opened.markdown).toMatch(/^가 글\n\n나 글\n\n!\[.*files\/a\.png.*\n\n다 글\n\n라 글\n$/);
});

test('컴퓨터에서 PDF는 BlockNote PDF 블록으로, 일반 파일은 백링크로 넣는다', async () => {
  const opened = await openEditor(FOUR);
  const pdfDrop = new DataTransfer();
  pdfDrop.items.add(new File(['%PDF-1.4'], 'doc.pdf', { type: '' }));
  const point = pointOn(opened, '나 글', { y: 0.9, x: 2 });
  fire(rowOf(opened, '나 글').inline, 'drop', pdfDrop, point);
  await expect.poll(opened.markdown).toContain(':::pdf {src="files/doc.pdf"} :::');

  const otherDrop = new DataTransfer();
  otherDrop.items.add(new File(['zip'], 'bundle.zip', { type: 'application/zip' }));
  fire(rowOf(opened, '다 글').inline, 'drop', otherDrop, pointOn(opened, '다 글', { y: 0.9, x: 2 }));
  await expect.poll(opened.markdown).toContain('[[files/bundle.zip]]');
});

test('파일을 저장하지 못하면 빈 줄을 남기지 않는다', async () => {
  let asked = 0;
  const opened = await openEditor(FOUR, { services: { ...sampleServices(), saveFile: () => ((asked += 1), Promise.reject(new Error('가득 참'))) } });
  const data = new DataTransfer();
  data.items.add(new File(['zip'], 'bundle.zip', { type: 'application/zip' }));
  fire(rowOf(opened, '나 글').inline, 'drop', data, pointOn(opened, '나 글', { y: 0.9, x: 2 }));
  await expect.poll(() => asked).toBe(1);
  await expect.poll(() => opened.editor.document.length).toBe(4);
  expect(opened.markdown()).toBe(FOUR);
});

test('이미지는 누르면 골라지고, 몸통을 끌면 옮겨진다', async () => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 60;
  const opened = await openEditor(`가 글\n\n![그림](${canvas.toDataURL()})\n\n나 글\n`);
  const image = () => opened.container.querySelector<HTMLImageElement>('.bn-editor img')!;
  await expect.poll(() => image().getBoundingClientRect().height).toBeGreaterThan(20);
  await userEvent.click(image());
  await expect.poll(() => opened.editor.getTextCursorPosition().block.type).toBe('image');
  await userEvent.dragAndDrop(image(), rowOf(opened, '나 글').content, { targetPosition: { x: 20, y: 20 } });
  expect(opened.editor.document.map(({ type }) => type)).toEqual(['paragraph', 'paragraph', 'image']);
});
