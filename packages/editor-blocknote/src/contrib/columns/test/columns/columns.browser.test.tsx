import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('저장된 너비대로 나란히 놓인다', async () => {
  await openEditor(':::columns\n\n:::column {width="25"}\n\n왼쪽\n\n:::\n\n:::column {width="75"}\n\n오른쪽\n\n:::\n\n:::\n');
  const [left, right] = ['왼쪽', '오른쪽'].map((text) => page.getByText(text, { exact: true }).element().closest('.dd-column')!.getBoundingClientRect());
  expect(left.top).toBe(right.top);
  expect(right.width / left.width).toBeCloseTo(3, 1);
});

test('빈 열에서 Backspace: 열이 하나 남으면 열 나누기를 푼다', async () => {
  const opened = await openEditor(':::columns\n\n:::column\n\n왼쪽\n\n:::\n\n:::column\n\n지울 글\n\n:::\n\n:::\n');
  opened.select('지울 글');
  await userEvent.keyboard('{Backspace}{Backspace}');
  await expect.poll(opened.markdown).toBe('왼쪽\n');
});

const THREE = ':::columns\n\n:::column\n\n왼쪽\n\n:::\n\n:::column\n\n가운데\n\n:::\n\n:::column\n\n오른쪽\n\n:::\n\n:::\n';
const resizers = () => page.getByRole('separator').elements();
const widthOf = (text: string) => page.getByText(text, { exact: true }).element().closest('.dd-column')!.getBoundingClientRect().width;

test('조절선은 첫 열에만 없다', async () => {
  await openEditor(THREE);
  expect(resizers()).toHaveLength(2);
});

test('조절선을 끌면 옆의 두 열만 바뀌고, 한 번에 되돌아간다', async () => {
  const changes: string[] = [];
  const opened = await openEditor(THREE, { onChange: (markdown) => changes.push(markdown) });
  const before = { markdown: opened.markdown(), right: widthOf('오른쪽') };
  await userEvent.dragAndDrop(resizers()[0]!, page.getByText('왼쪽', { exact: true }), { targetPosition: { x: 120, y: 5 }, steps: 10 });
  await expect.poll(opened.markdown).toMatch(/:::column \{width=/);
  expect(widthOf('왼쪽')).toBeLessThan(widthOf('가운데') / 2);
  expect(Math.abs(widthOf('오른쪽') - before.right)).toBeLessThan(2);
  expect(changes).toHaveLength(1);
  opened.editor.undo();
  await expect.poll(opened.markdown).toBe(before.markdown);
  await expect.poll(() => Math.abs(widthOf('왼쪽') - before.right)).toBeLessThan(2);
});

test('열 안에 또 있는 열도 자기 열끼리만 바꾼다', async () => {
  const inner = ':::columns\n\n:::column\n\n안왼쪽\n\n:::\n\n:::column\n\n안오른쪽\n\n:::\n\n:::';
  const opened = await openEditor(`:::columns\n\n:::column\n\n${inner}\n\n:::\n\n:::column\n\n바깥\n\n:::\n\n:::\n`);
  expect(opened.container.querySelectorAll('.dd-column')).toHaveLength(4);
  expect(resizers()).toHaveLength(2);
  const outside = widthOf('바깥');
  await userEvent.dragAndDrop(resizers()[0]!, page.getByText('안왼쪽', { exact: true }), { targetPosition: { x: 70, y: 5 }, steps: 10 });
  await expect.poll(() => widthOf('안오른쪽') / widthOf('안왼쪽')).toBeGreaterThan(1.3);
  expect(widthOf('바깥')).toBe(outside);
});

test('열 안의 손잡이는 조절선을 덮지 않는다', async () => {
  await openEditor(THREE);
  await userEvent.hover(page.getByText('가운데', { exact: true }));
  const handle = page.getByRole('button', { name: '블록 메뉴 열기' });
  await expect.element(handle).toBeVisible();
  expect(page.getByRole('button', { name: '블록 추가' }).elements()).toHaveLength(0);
  expect(handle.element().closest('.bn-side-menu')!.getBoundingClientRect().left).toBeGreaterThanOrEqual(resizers()[0]!.getBoundingClientRect().right);
});

test('여백에서 끌면 열 나누기를 틀째 고르고, 안의 손잡이로 통째로 복제한다', async () => {
  const opened = await openEditor(`머리글\n\n${THREE}\n꼬리글\n`);
  opened.container.style.paddingInlineStart = '200px';
  const frame = opened.container.querySelector<HTMLElement>('.dd-columns')!;
  const top = frame.getBoundingClientRect().top - opened.container.getBoundingClientRect().top;
  await userEvent.dragAndDrop(opened.container, frame, { sourcePosition: { x: 100, y: top + 6 }, targetPosition: { x: 300, y: 20 }, steps: 5 });
  const picked = [...opened.container.querySelectorAll('[data-block-selected]')];
  expect(picked).toEqual([frame]);
  expect(getComputedStyle(frame).boxShadow).not.toBe('none');
  await userEvent.hover(page.getByText('가운데', { exact: true }));
  await userEvent.click(page.getByRole('button', { name: '블록 메뉴 열기' }));
  expect(page.getByRole('menuitem').elements()).toHaveLength(2);
  await userEvent.click(page.getByRole('menuitem', { name: '복제' }));
  await expect.poll(() => opened.container.querySelectorAll('.dd-columns').length).toBe(2);
  expect(opened.markdown().endsWith('꼬리글\n')).toBe(true);
});
